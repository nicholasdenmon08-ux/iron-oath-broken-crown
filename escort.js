// Escort work (docs/adventurer.md): someone in your town wants to reach another place in the kingdom and will pay for company on
// the road. They travel in your party as companions do, pay on safe arrival from their own purse, and remember being let down.
// Nobody is created, one client at a time. Provisional balance for Nicholas and Sid.
import {transferGold} from './integration.js';
import {planRoute} from './travel-network.js';
import {together, dutyBlock, syncParty, recordedTown} from './travel-party.js';
import {localTown} from './exploration.js';
import {isAutonomousNpc, isMinor, isCaptive, adjustTrust} from './society-common.js';
import {hiddenHeirs} from './heir-privacy.js';
import {displayName} from './npc-identity.js';

export const ESCORT = Object.freeze({base: 4, perDay: 3, renownStep: 20, days: 30, offers: 3, trust: 8});
const need = (ok, why) => { if (!ok) throw Error(why); };
const state = w => w.escorts ??= {contracts: {}, done: {}};
const townOf = (w, x) => recordedTown(w, x) ?? localTown(w, w.actors[x].regionId); // where the party rules say they stand
const hash = s => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
export const contractOf = (w, id) => w.escorts?.contracts?.[id] ?? null;
const taken = (w, x) => Object.values(w.escorts?.contracts ?? {}).some(c => c.client === x);
// Who would pay to be taken somewhere this week, and where. The same people ask all week.
export function escortOffers(w, id) {
  const a = w.actors[id]; if (!a?.alive || isMinor(w, a) || isCaptive(w, id) || w.exploration?.journeys?.[id] || contractOf(w, id)) return [];
  const from = townOf(w, id), week = Math.floor(w.day / 7), hidden = hiddenHeirs(w, id), out = [];
  const places = Object.values(w.geography?.places ?? {}).filter(p => ['village', 'city'].includes(p.type) && p.region === a.regionId && p.id !== from).sort((x, y) => x.id < y.id ? -1 : 1); if (!places.length) return out;
  const folk = Object.values(w.actors).filter(t => t.id !== id && t.alive && t.regionId === a.regionId && isAutonomousNpc(t) && !hidden.has(t.id) && !isMinor(w, t) && !taken(w, t.id) && together(w, id, t.id) && !dutyBlock(w, t.id)).sort((x, y) => hash(x.id + ':' + week) - hash(y.id + ':' + week));
  for (const t of folk) {
    if (out.length === ESCORT.offers) break; const to = places[hash(t.id + '>' + week) % places.length], route = planRoute(w, from, to.id, {mode: 'foot'}); if (!route) continue;
    const fee = ESCORT.base + ESCORT.perDay * Math.ceil(route.days) + Math.min(10, Math.floor((a.renown ?? 0) / ESCORT.renownStep)); if ((t.gold ?? 0) < fee) continue;
    out.push({client: t.id, name: displayName(w, t), to: to.id, place: to.name, days: Math.ceil(route.days), fee});
  }
  return out;
}
export function acceptEscort(w, id, client) {
  const o = escortOffers(w, id).find(x => x.client === client); need(o, 'Nobody by that name is asking for an escort here');
  return state(w).contracts[id] = {...o, day: w.day, due: w.day + ESCORT.days};
}
function end(w, id, c, kept) {
  delete state(w).contracts[id]; const a = w.actors[id], t = w.actors[c.client]; if (!a || !t) return;
  adjustTrust(w, c.client, id, kept ? ESCORT.trust : -ESCORT.trust); a.renown = Math.max(0, (a.renown ?? 0) + (kept ? 1 : -1));
  (w.notices ??= []).push({actor: id, day: w.day, text: kept ? t.name + ' arrived safely and paid you ' + c.paid + ' gold.' : 'You did not see ' + t.name + ' to ' + c.place + '. Word of it gets about.'});
}
export function releaseEscort(w, id) { const c = contractOf(w, id); need(c, 'You have nobody to escort'); need(!w.exploration?.journeys?.[c.client], 'You cannot leave them on the road'); end(w, id, c, false); }
// Called as the player sets out (exploration.js): the client comes along if they are still beside them and free to go.
export function escortDepart(w, id) {
  const c = contractOf(w, id), t = c && w.actors[c.client]; if (!c || !t?.alive || w.exploration.journeys[c.client] || !together(w, id, c.client) || dutyBlock(w, c.client)) return;
  w.exploration.journeys[c.client] = {with: id}; syncParty(w, id);
}
export function escortArrive(w, id, place, came) {
  const c = contractOf(w, id); if (!c || c.to !== place.id || !came.has(c.client)) return;
  c.paid = Math.min(c.fee, Math.floor(w.actors[c.client].gold ?? 0)); if (c.paid > 0) transferGold(w, 'actor:' + c.client, 'actor:' + id, c.paid, 'escort fee'); state(w).done[id] = (state(w).done[id] ?? 0) + 1; end(w, id, c, true);
}
export function escortTick(w) {
  for (const [id, c] of Object.entries(w.escorts?.contracts ?? {})) if (!w.actors[id]?.alive || !w.actors[c.client]?.alive) delete w.escorts.contracts[id]; else if (w.day > c.due && !w.exploration?.journeys?.[c.client]) end(w, id, c, false);
}
export const escortView = (w, id) => ({contract: contractOf(w, id), offers: escortOffers(w, id), completed: w.escorts?.done?.[id] ?? 0, onRoad: !!(contractOf(w, id) && w.exploration?.journeys?.[contractOf(w, id).client])});
