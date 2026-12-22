// Friendly bouts on the road: connects the existing encounter (exploration.js), sworn officers (battleCommand) and
// the party combat engine (tactical/party-combat.js). Autonomous adult NPCs only, so no absent player can be hurt.
// Never lethal, no stakes and no rewards: whoever goes down takes an ordinary wound, which cannot kill.
import {ACTIONS, createPartyEncounter, resolveCombatRound} from './tactical/party-combat.js';
import {inTacticalBattle} from './tactical/encounter.js';
import {hiddenHeirs} from './heir-privacy.js';
import {isAutonomousNpc, isMinor} from './society-common.js';
import {displayName} from './npc-identity.js';
import {socialTrust} from './social-memory.js';
import {spendTurn} from './integration.js';
import {draw} from './variation.js';

export const BOUT_ACTIONS = Object.freeze(ACTIONS.filter(a => a !== 'retreat'));
const MIN_HEALTH = 50, MIN_TRUST = 40; // an NPC who distrusts the player declines

// Whoever stopped you: on arrival, or mid-journey (exploration.js road stops) for as long as the party is held there.
function meeting(w, id) {
  const m = w.exploration?.encounters?.[id];
  return m && (!m.road || w.exploration.journeys?.[id]?.paused) ? m : null;
}
const fit = (w, x) => !!x?.alive && !isMinor(w, x) && (x.health ?? 100) >= MIN_HEALTH && !w.travel?.[x.id] &&
  (!w.exploration?.journeys?.[x.id] || !!meeting(w, x.id)?.road) && !w.warLedger?.captives?.[x.id] && !inTacticalBattle(w, x.id);
// Mid-journey the traveller still counts as in the kingdom they left, while the road may already be in the next one.
const roadside = (w, id) => meeting(w, id)?.region ?? w.actors[id].regionId;
const fitNpc = (w, id, x, region = roadside(w, id)) => isAutonomousNpc(x) && fit(w, x) && x.regionId === region && !hiddenHeirs(w, id).has(x.id);

const willing = (w, id, x, region) => fitNpc(w, id, x, region) && socialTrust(x, id) >= MIN_TRUST;

// Sworn officers travelling in the same kingdom: the companions the game already recognises.
const companionsOf = (w, id) => Object.values(w.battleCommand?.officers ?? {}).filter(o => o.lord === id && o.status === 'active')
  .map(o => w.actors[o.officer]).filter(x => x && willing(w, id, x, w.actors[id].regionId) && x.id !== meeting(w, id)?.contact).sort((a, b) => a.id.localeCompare(b.id));
const secondFor = (w, id, taken) => Object.values(w.actors).filter(x => willing(w, id, x) && !taken.includes(x.id) &&
  w.battleCommand?.officers?.[x.id]?.lord !== id).sort((a, b) => a.id.localeCompare(b.id))[0] ?? null;

// A bout belongs to one meeting. Moving on or listening ends it with nothing further owed, and so does a new day,
// except on the road, where the same meeting can last overnight: the bout keeps, so it is never paid for or fought twice.
function current(w, id) {
  const b = w.personalBouts?.[id], m = meeting(w, id);
  return b && m && b.contact === m.contact && b.met === m.day && (m.road || b.day === w.day) ? b : null;
}

function blockedBy(w, id) {
  const m = meeting(w, id), a = w.actors[id];
  if (!m) return 'Nobody has stopped you on the road';
  if (current(w, id)) return 'You have already crossed blades with this traveller';
  if (!fit(w, a)) return (a?.health ?? 100) < MIN_HEALTH ? 'You are too badly hurt to spar' : 'You cannot spar now';
  if (!fitNpc(w, id, w.actors[m.contact])) return 'They are not able to spar';
  if (!willing(w, id, w.actors[m.contact])) return 'They do not trust you enough to cross blades with you';
  return null;
}

export function boutView(w, id) {
  if (!meeting(w, id)) return null;
  const b = current(w, id), reason = blockedBy(w, id);
  if (!b) return {status: 'offer', available: !reason, reason, companions: reason ? [] : companionsOf(w, id).map(x => ({id: x.id, name: displayName(w, x)}))};
  const e = b.encounter;
  return {status: e.status, round: e.round, actions: e.status === 'active' ? BOUT_ACTIONS : [],
    result: e.status === 'active' ? null : e.winnerSide === null ? 'draw' : e.winnerSide === 0 ? 'won' : 'lost',
    fighters: e.fighters.map(f => ({id: f.id, name: f.name, you: f.id === id, side: f.side, hp: f.hp, stamina: f.stamina, weapon: f.weapon, protection: f.protection, status: f.status})),
    events: e.log.at(-1)?.events ?? []};
}

export function personalCombat(w, id, body, secret) {
  const bout = current(w, id);
  if (body?.action === 'start') {
    const reason = blockedBy(w, id);
    if (reason) throw Error(reason);
    const m = meeting(w, id), ours = [id], theirs = [m.contact];
    if (body.companion != null) {
      if (!companionsOf(w, id).some(x => x.id === body.companion)) throw Error('That companion is not here or not fit to spar');
      const second = secondFor(w, id, [id, m.contact, body.companion]);
      if (!second) throw Error('They have nobody to stand with them: spar alone');
      ours.push(body.companion); theirs.push(second.id);
    }
    const encounter = createPartyEncounter(w, {id: `bout:${w.day}:${id}:${m.contact}`, mode: ours.length > 1 ? 'party' : 'duel', sideA: ours, sideB: theirs, seed: ''});
    spendTurn(w, id, '/personal-combat');
    (w.personalBouts ??= {})[id] = {contact: m.contact, met: m.day, day: w.day, encounter};
  } else {
    if (!bout || bout.encounter.status !== 'active') throw Error('No bout is under way');
    if (!BOUT_ACTIONS.includes(body?.action)) throw Error('Unknown combat action');
    const e = bout.encounter, foe = e.fighters.find(f => f.id === body.target && f.side === 1 && f.status === 'fighting');
    // The seed is derived for this call only and never stored, so a save or a response cannot reveal coming rolls.
    e.seed = String(draw(secret, id, w.day, e.id));
    try {
      resolveCombatRound(w, e, {[id]: {action: body.action, target: foe?.id}});
      // Your part is over once you are down or yield; your companion does not fight on without you.
      const me = e.fighters.find(f => f.id === id);
      if (me.status !== 'fighting' && e.status === 'active') {
        for (const f of e.fighters) if (f.side === 0 && f.status === 'fighting') f.status = 'surrendered';
        resolveCombatRound(w, e);
      }
    } finally { e.seed = ''; }
  }
  return boutView(w, id);
}
