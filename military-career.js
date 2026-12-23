// A soldier's life, from the ranks to knighthood (docs/military-career.md). Every title comes from what a person has really done:
// days of service, battles fought, the experience they earned and the men they lead. Nobody is created and no title is bought.
//  - Guards, captains of the guard and paid soldiers gain service; drill alone never takes anyone past `drill` experience.
//  - A captain whose side wins a war earns renown and experience.
//  - Only the ruler of the kingdom confers knighthood, on someone who has earned it, with a gift from the ruler's own purse.
import {markDeed} from './possessions.js';
import {transferGold} from './integration.js';
import {currentEmployment} from './employment.js';
import {HOUSEHOLD} from './public-finance.js';
import {tell} from './realm-wars.js';
import {adjustTrust, isMinor, isCaptive} from './society-common.js';
import {controllingAccount} from './absence.js';
import {hiddenHeirs} from './heir-privacy.js';
import {displayName} from './npc-identity.js';

// Provisional balance for Nicholas and Sid.
export const CAREER = Object.freeze({every: 28, drill: 30, veteranDays: 180, veteranBattles: 3, veteranXp: 20, officerXp: 40, command: 20, gift: 20, renown: 5, victoryXp: 10, between: 364});
const need = (ok, why) => { if (!ok) throw Error(why); };
const record = a => a.military ??= {experience: 0, victories: 0, defeats: 0, doctrine: 'balanced'};
const fought = m => (m?.victories ?? 0) + (m?.defeats ?? 0);
const captainPost = (w, id) => Object.values(w.castles ?? {}).some(c => c.posts.captain?.id === id);
export const veteran = a => { const m = a?.military; return !!m && ((m.served ?? 0) >= CAREER.veteranDays || fought(m) >= CAREER.veteranBattles || (m.experience ?? 0) >= CAREER.veteranXp); };
export function careerOf(w, id) {
  const a = w.actors[id], m = a?.military; if (!a) return null; const leads = (a.soldiers ?? 0) >= CAREER.command;
  const title = m?.knighted ? (leads ? 'Knight commander' : 'Knight') : leads ? 'Commander' : captainPost(w, id) || (m?.experience ?? 0) >= CAREER.officerXp ? 'Officer' : veteran(a) ? 'Veteran' : (m?.served ?? 0) > 0 || fought(m) > 0 ? 'Soldier' : null;
  return {title, served: m?.served ?? 0, battles: fought(m), experience: Math.round(m?.experience ?? 0), knighted: m?.knighted ? {day: m.knighted.day, by: w.actors[m.knighted.by] ? displayName(w, w.actors[m.knighted.by]) : 'the crown'} : null, deeds: (m?.deeds ?? []).slice(-5)};
}
export function knightBlock(w, id, other) {
  const a = w.actors[id], t = w.actors[other], r = t && w.regions[t.regionId];
  if (!a?.alive || !t?.alive || id === other) return 'Choose someone else'; if (!r || r.owner !== id) return 'Only the ruler of their kingdom confers knighthood';
  if (isCaptive(w, id) || isCaptive(w, other)) return 'A captive can neither give nor receive it'; if (a.kind !== 'authority' && isMinor(w, a)) return 'You are too young to confer it';
  if (isMinor(w, t)) return 'Only an adult can be knighted'; if (t.military?.knighted) return 'They are already knighted'; if (!veteran(t)) return 'They have not yet earned it: knighthood follows real service';
  if ((a.gold ?? 0) < CAREER.gift) return 'The accolade carries a gift of ' + CAREER.gift + ' gold'; return null;
}
export function knight(w, id, other) {
  const why = knightBlock(w, id, other); need(!why, why); const t = w.actors[other];
  transferGold(w, 'actor:' + id, 'actor:' + other, CAREER.gift, 'the accolade'); record(t).knighted = {by: id, day: w.day, region: t.regionId}; t.renown = (t.renown ?? 0) + CAREER.renown;
  adjustTrust(w, other, id, 15); tell(w, 'knighted', other, {by: id, region: t.regionId}); (w.notices ??= []).push({actor: other, day: w.day, text: displayName(w, w.actors[id]) + ' has knighted you.'}); return t;
}
function serving(w) {
  const out = new Set(); for (const c of Object.values(w.castles ?? {})) { for (const g of c.guards ?? []) if (g.arrives <= w.day) out.add(g.id); if (c.posts.captain?.arrives <= w.day) out.add(c.posts.captain.id); }
  for (const x of Object.values(w.society?.employment?.contracts ?? {})) if (x.status === 'active' && ['soldier', 'swordsman'].includes(x.profession)) out.add(x.worker);
  return out;
}
function victories(w) {
  for (const war of Object.values(w.realmWars?.records ?? {})) {
    if (war.status !== 'ended' || war.honoured) continue; war.honoured = true; const t = war.terms; if (!t) continue;
    const other = t.by === 'attacker' ? 'defender' : 'attacker', side = (t.cede?.length || t.reparations > 0) ? t.by : (t.restore?.length || t.reparations < 0) ? other : null, c = side && w.actors[war.captains?.[side]]; if (!c?.alive) continue;
    const m = record(c); m.experience = Math.min(100, (m.experience ?? 0) + CAREER.victoryXp); c.renown = (c.renown ?? 0) + CAREER.renown; const deed = 'won the war of ' + w.regions[war.attacker].name + ' and ' + w.regions[war.defender].name; (m.deeds ??= []).push({day: w.day, deed}); markDeed(c, w.day, deed); if (m.deeds.length > 20) m.deeds.shift();
  }
}
export function militaryCareerTick(w) {
  if (w.day % 7 === 0) victories(w);
  if (w.day % CAREER.every) return; const men = serving(w);
  for (const id of men) { const a = w.actors[id]; if (!a?.alive) continue; const m = record(a); m.served = (m.served ?? 0) + CAREER.every; if ((m.experience ?? 0) < CAREER.drill) m.experience = (m.experience ?? 0) + 1; }
  if (w.day % CAREER.between) return;
  // A crown without a player honours its own, one at a time, and only from what its household can spare.
  const hidden = hiddenHeirs(w, null);
  for (const r of Object.values(w.regions)) {
    const a = w.actors[r.owner]; if (!a?.alive || a.id === 'rowan' || a.kind === 'player' || controllingAccount(w, a.id) || (a.gold ?? 0) < HOUSEHOLD.floor + CAREER.gift) continue;
    const best = Object.values(w.actors).filter(t => t.alive && t.regionId === r.id && !hidden.has(t.id) && veteran(t) && !knightBlock(w, a.id, t.id)).sort((x, y) => fought(y.military) - fought(x.military) || (y.military.experience ?? 0) - (x.military.experience ?? 0) || (y.military.served ?? 0) - (x.military.served ?? 0) || (x.id < y.id ? -1 : 1))[0];
    if (best) knight(w, a.id, best.id);
  }
}
export function militaryCareerView(w, id) {
  const hidden = hiddenHeirs(w, id), mine = Object.values(w.regions).filter(r => r.owner === id), serves = serving(w);
  return {own: careerOf(w, id), gift: CAREER.gift, worthy: mine.length ? Object.values(w.actors).filter(t => t.alive && !hidden.has(t.id) && mine.some(r => r.id === t.regionId) && (serves.has(t.id) || t.military) && !knightBlock(w, id, t.id)).slice(0, 10).map(t => ({id: t.id, name: displayName(w, t), ...careerOf(w, t.id)})) : []};
}
