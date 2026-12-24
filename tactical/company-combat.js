// Ten against ten, one person at a time, on the ordinary combat rules (party-combat.js): this module only turns a leader's order for the
// whole side into what each of their people does. Someone broken or badly hurt still looks to themselves, whatever the order.
import {createPartyEncounter, resolveCombatRound} from './party-combat.js';
export const COMPANY_ORDERS = Object.freeze({free: 'Fight as you see fit', press: 'Press the attack', focus: 'All on one foe', hold: 'Hold the line', rest: 'Fall back a step and recover', withdraw: 'Leave the field'});
const broken = f => f.morale <= 22 || f.hp <= 18;
export const createCompany = (w, o) => createPartyEncounter(w, {...o, mode: 'company'});
// order: {order, target?} for one side. The leader (first of the side) may be given an action of their own: {leader: {action, target?}}.
export function companyOrders(enc, side, {order = 'free', target = null, leader = null} = {}) {
  if (!Object.hasOwn(COMPANY_ORDERS, order)) throw Error('Unknown order'); const ours = enc.fighters.filter(f => f.side === side), foes = enc.fighters.filter(f => f.side !== side && f.status === 'fighting'), out = {};
  if (order === 'focus' && !foes.some(f => f.id === target)) throw Error('Choose a foe who is still fighting');
  const aimed = {};
  for (const f of ours) {
    if (f.status !== 'fighting') continue; if (f === ours[0] && leader) { out[f.id] = {action: leader.action, ...(leader.target ? {target: leader.target} : {})}; continue; }
    if (order === 'withdraw') { out[f.id] = {action: 'retreat'}; continue; } if (order === 'free' || broken(f)) { if (f.kind !== 'npc') out[f.id] = {action: 'block'}; continue; }
    if (order === 'rest') { out[f.id] = {action: 'recover'}; continue; }
    // Holding: whoever was struck at last round guards (one foe can be turned aside, more must be blocked); the rest strike back or get their breath.
    const threats = foes.filter(x => x.lastTarget === f.id).length;
    if (order === 'hold' && (threats || enc.round === 0 || f.stamina < 45)) { out[f.id] = {action: f.stamina < 25 || (!threats && enc.round > 0) ? 'recover' : threats === 1 && f.stamina >= 40 ? 'parry' : 'block'}; continue; }
    if (f.stamina < 20) { out[f.id] = {action: 'recover'}; continue; }
    const at = order === 'focus' ? target : [...foes].sort((a, b) => (aimed[a.id] ?? 0) - (aimed[b.id] ?? 0) || a.hp - b.hp || (a.id < b.id ? -1 : 1))[0]?.id; aimed[at] = (aimed[at] ?? 0) + 1;
    out[f.id] = {action: order === 'press' && f.stamina >= 70 ? 'heavy' : 'attack', target: at};
  }
  return out;
}
export const companyRound = (w, enc, a = {}, b = {}) => resolveCombatRound(w, enc, {...companyOrders(enc, 0, a), ...companyOrders(enc, 1, b)});
