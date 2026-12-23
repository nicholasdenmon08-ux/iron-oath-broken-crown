// Friendly bouts on the road: connects the existing encounter (exploration.js), sworn officers (battleCommand) and
// the party combat engine (tactical/party-combat.js). Autonomous adult NPCs only, so no absent player can be hurt.
// Robbers (road-hostile.js) are fought here too: the same rounds, but no invitation, no turn spent, and what follows stays.
// Never lethal, no stakes and no rewards: whoever goes down takes an ordinary wound, which cannot kill.
import {ACTIONS, createPartyEncounter, resolveCombatRound} from './tactical/party-combat.js';
import {inTacticalBattle} from './tactical/encounter.js';
import {hiddenHeirs} from './heir-privacy.js';
import {isAutonomousNpc, isMinor} from './society-common.js';
import {displayName} from './npc-identity.js';
import {socialTrust} from './social-memory.js';
import {spendTurn} from './integration.js';
import {draw} from './variation.js';
import {missionOf} from './engine.js';
import {bandOf, settleRobbery} from './road-hostile.js';
import {MAX_COMPANIONS, MIN_HEALTH, travelsWith, together} from './travel-party.js';

export const BOUT_ACTIONS = Object.freeze(ACTIONS.filter(a => a !== 'retreat'));
export {MAX_COMPANIONS};
const MIN_TRUST = 40; // an NPC who distrusts the player declines

// Whoever stopped you: on arrival, or mid-journey (exploration.js road stops) for as long as the party is held there.
function meeting(w, id) {
  const m = w.exploration?.encounters?.[id];
  return m && (!m.road || w.exploration.journeys?.[id]?.paused) ? m : null;
}
const fit = (w, x, lord) => !!x?.alive && !isMinor(w, x) && (x.health ?? 100) >= MIN_HEALTH && !w.travel?.[x.id] &&
  (!w.exploration?.journeys?.[x.id] || !!meeting(w, x.id)?.road || !!lord && travelsWith(w, lord, x.id)) && !w.warLedger?.captives?.[x.id] && !inTacticalBattle(w, x.id);
// Mid-journey the traveller still counts as in the kingdom they left, while the road may already be in the next one.
const roadside = (w, id) => meeting(w, id)?.region ?? w.actors[id].regionId;
const fitNpc = (w, id, x, region = roadside(w, id)) => isAutonomousNpc(x) && fit(w, x, id) && x.regionId === region && !hiddenHeirs(w, id).has(x.id);

const willing = (w, id, x, region) => fitNpc(w, id, x, region) && socialTrust(x, id) >= MIN_TRUST;

// Sworn officers who are really there: on the road only those travelling with you, elsewhere those in the same place.
const companionsOf = (w, id) => Object.values(w.battleCommand?.officers ?? {}).filter(o => o.lord === id && o.status === 'active')
  .map(o => w.actors[o.officer]).filter(x => x && !missionOf(w, x.id) && (w.exploration?.journeys?.[id] ? travelsWith(w, id, x.id) && fitNpc(w, id, x, w.actors[id].regionId) : willing(w, id, x, w.actors[id].regionId) && together(w, id, x.id)) && x.id !== meeting(w, id)?.contact).sort((a, b) => a.id.localeCompare(b.id));
// Who would stand with the opponent, in the order they would be called: willing people of the same place, never your own officers.
const secondsFor = (w, id) => Object.values(w.actors).filter(x => x.id !== id && x.id !== meeting(w, id)?.contact && willing(w, id, x) &&
  w.battleCommand?.officers?.[x.id]?.lord !== id).sort((a, b) => a.id.localeCompare(b.id)).slice(0, MAX_COMPANIONS);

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
  if (m.hostile) return !fit(w, a) ? (a?.health ?? 100) < MIN_HEALTH ? 'You are too badly hurt to fight' : 'You cannot fight now' : bandOf(w, id, m).length ? null : 'They have already gone on their way';
  if (!fit(w, a)) return (a?.health ?? 100) < MIN_HEALTH ? 'You are too badly hurt to spar' : 'You cannot spar now';
  if (!fitNpc(w, id, w.actors[m.contact])) return 'They are not able to spar';
  if (!willing(w, id, w.actors[m.contact])) return 'They do not trust you enough to cross blades with you';
  return null;
}

export function boutView(w, id) {
  if (!meeting(w, id)) return null;
  const b = current(w, id), reason = blockedBy(w, id), hostile = !!meeting(w, id).hostile;
  if (!b) {
    const named = list => list.map(x => ({id: x.id, name: displayName(w, x)})), companions = reason ? [] : companionsOf(w, id);
    if (hostile) return {status: 'offer', hostile, available: !reason, reason, companions: named(companions), seconds: reason ? [] : named(bandOf(w, id, meeting(w, id)))};
    return {status: 'offer', available: !reason, reason, companions: named(companions), seconds: companions.length ? named(secondsFor(w, id)) : []};
  }
  const e = b.encounter, over = e.status !== 'active';
  return {status: e.status, ...(hostile ? {hostile, outcome: meeting(w, id).outcome ?? null} : {}), round: e.round, actions: e.status === 'active' ? hostile ? ACTIONS : BOUT_ACTIONS : [],
    result: e.status === 'active' ? null : e.winnerSide === null ? 'draw' : e.winnerSide === 0 ? 'won' : 'lost',
    fighters: e.fighters.map(f => ({id: f.id, name: f.name, you: f.id === id, side: f.side, hp: f.hp, stamina: f.stamina, weapon: f.weapon, protection: f.protection, status: f.status})),
    wounded: over ? e.fighters.filter(f => f.status === 'down').map(f => f.id) : [],
    events: e.log.slice(b.shown ?? -1).flatMap(r => r.events)}; // everything since your last order
}

export function personalCombat(w, id, body, secret) {
  const bout = current(w, id);
  if (body?.action === 'start') {
    const reason = blockedBy(w, id);
    if (reason) throw Error(reason);
    const m = meeting(w, id);
    if (m.hostile) { // everyone travelling with you is in it, and so is every robber
      const sideA = [id, ...companionsOf(w, id).slice(0, MAX_COMPANIONS).map(x => x.id)], sideB = bandOf(w, id, m).map(x => x.id);
      const encounter = createPartyEncounter(w, {id: `road:${w.day}:${id}:${m.contact}`, mode: sideA.length + sideB.length > 2 ? 'party' : 'duel', sideA, sideB, lethal: true, seed: ''}); // `lethal` here means the engine's heavier wound: it never kills
      (w.personalBouts ??= {})[id] = {contact: m.contact, met: m.day, day: w.day, encounter, from: Object.fromEntries(encounter.fighters.map(f => [f.id, f.hp]))};
      return boutView(w, id);
    }
    const ours = [id], theirs = [m.contact];
    const chosen = body.companions ?? (body.companion != null ? [body.companion] : []);
    if (!Array.isArray(chosen) || new Set(chosen).size !== chosen.length) throw Error('Choose each companion once');
    if (chosen.length > MAX_COMPANIONS) throw Error('At most ' + MAX_COMPANIONS + ' companions can stand with you');
    if (chosen.length) {
      const able = new Set(companionsOf(w, id).map(x => x.id)), seconds = secondsFor(w, id);
      if (!chosen.every(x => able.has(x))) throw Error('That companion is not here or not fit to spar');
      if (seconds.length < chosen.length) throw Error(seconds.length ? 'They have only ' + seconds.length + ' to stand with them: bring fewer companions' : 'They have nobody to stand with them: spar alone');
      ours.push(...chosen); theirs.push(...seconds.slice(0, chosen.length).map(x => x.id));
    }
    const encounter = createPartyEncounter(w, {id: `bout:${w.day}:${id}:${m.contact}`, mode: ours.length > 1 ? 'party' : 'duel', sideA: ours, sideB: theirs, seed: ''});
    spendTurn(w, id, '/personal-combat');
    (w.personalBouts ??= {})[id] = {contact: m.contact, met: m.day, day: w.day, encounter};
  } else {
    if (!bout || bout.encounter.status !== 'active') throw Error('No bout is under way');
    const robbers = !!meeting(w, id).hostile;
    if (!(robbers ? ACTIONS : BOUT_ACTIONS).includes(body?.action)) throw Error('Unknown combat action');
    const e = bout.encounter, foe = e.fighters.find(f => f.id === body.target && f.side === 1 && f.status === 'fighting');
    // The seed is derived for this call only and never stored, so a save or a response cannot reveal coming rolls.
    e.seed = String(draw(secret, id, w.day, e.id));
    bout.shown = e.log.length;
    try {
      resolveCombatRound(w, e, {[id]: {action: body.action, target: foe?.id}});
      // Yielding yields for your whole party. If you are knocked down, your companions decide for themselves and
      // fight on: the rest is resolved at once (the engine stops at round 20), as you have no more orders to give.
      const me = e.fighters.find(f => f.id === id);
      if (['surrendered', 'retreated'].includes(me.status) && e.status === 'active') for (const f of e.fighters) if (f.side === 0 && f.status === 'fighting') f.status = me.status;
      while (me.status !== 'fighting' && e.status === 'active') resolveCombatRound(w, e);
    } finally { e.seed = ''; }
    if (robbers && e.status !== 'active') settleRobbery(w, id, bout);
  }
  return boutView(w, id);
}
