// What the kingdom's working people do, and what it costs to take them away from it.
// Every adult is in one place at a time: under arms, on a building crew, or at the ordinary work of fields, woods, mines and
// workshops. Harvests, timber, ore, homes and roads follow from how many are really there. Gold only changes hands: the
// people's common purse (demography.purse) fills from wages and empties into taxes and the market. Nothing is made up.
import {demographics, demographicCapacity, conditions} from './demography.js';
import {transferGold} from './integration.js';
import {treasuryReserve} from './public-finance.js';
import {MARKET_TARGETS, DEFAULT_MARKET_TARGET} from './market-price.js';
import {isAutonomousNpc, isMinor, isCaptive} from './society-common.js';

// Provisional balance for Nicholas and Sid. crewMax: share of the working people a kingdom puts to building.
export const WORKS = Object.freeze({crewMax: .05, handsPerHome: 2.5, handsPerGold: 4, roadCrew: 400, canalCrew: 100, soldiersPerGold: 4, homeRoom: 1.1, startRoom: 1.15, spend: .1, hire: .02, keep: 150});
const ORDINARY = .6; // the share of the people at work when these yields were set
// Fields cannot be worked under a siege, and are half-tended in a revolt.
export const peace = (w, r) => w.sieges?.[r.id] ? .5 : (r.unrest ?? 0) >= 60 ? .85 : 1;
export const labour = (w, r) => demographicCapacity(r).farmhands / ORDINARY * peace(w, r); // people-equivalents of ordinary work
// Dry country (climate 'arid') farms its oases: a fifth of its hands keep flocks that live through a drought, and wells and
// canals (r.irrigation, 0-80, dug and kept by its own crews) spare its fields part of what a drought or a storm would take.
export const isArid = r => r.climate ? r.climate === 'arid' : r.realm === 'Yamamah';
export const ARID = Object.freeze({herders: .2, flocks: 90, saved: .75, most: 80});
export function yieldOf(r, harvest = r.weather?.harvest ?? 100) {
  if (!isArid(r) || harvest >= 100) return harvest;
  return ARID.herders * Math.max(harvest, ARID.flocks) + (1 - ARID.herders) * (harvest + (100 - harvest) * ARID.saved * (r.irrigation ?? 0) / 100);
}
export const harvestRate = r => r.realm === 'Yamamah' ? .14 : .18;
// People work harder at what is scarce and turn to other things when the barns or the market are full, so stocks settle
// instead of growing without end or running out for want of a few more hands.
export function effort(stock, low, high) { return stock < low ? 1.2 : stock <= 4 * low ? 1 : stock >= high ? .4 : 1 - .6 * (stock - 4 * low) / (high - 4 * low); }
const granaryDays = r => ((r.foodSupply ?? 0) + (r.grainReserve ?? 0)) / Math.max(1, r.foodDemand ?? 1);
export const dailyHarvest = (w, r, harvest = r.weather?.harvest ?? 100) => Math.floor(labour(w, r) * harvestRate(r) * effort(granaryDays(r), 14, 730) * yieldOf(r, harvest) / 100);
export const marketEffort = (r, good) => { const t = (MARKET_TARGETS[good] ?? DEFAULT_MARKET_TARGET) * Math.max(.1, (r.population ?? 0) / 10000); return effort(r.market?.[good] ?? 0, t, 40 * t); };
// Foresters thin a full wood freely, but take no more than grows back once half of it is gone (ecology.js: 80 years to regrow),
// and nothing below that until it recovers: in a dry or cold country it grows more slowly than that.
export const timberCut = (w, r) => { const e = r.ecology, cap = e?.capacity?.forest ?? e?.forestCapacity ?? 0, n = crewed(w, r, 5); return e && e.forest < cap * .45 ? 0 : e && e.forest < cap / 2 ? Math.min(n, Math.floor((w.day % 28 + 1) * cap / 29200) - Math.floor(w.day % 28 * cap / 29200)) : n; };
// Coppice and deadwood for the hearth come from a standing wood: a full yield while two fifths of it stand, less as it is stripped, none if it is closed.
export const coppice = r => { const e = r.ecology, cap = e?.capacity?.forest ?? e?.forestCapacity ?? 0; return !e || !cap ? 1 : e.policy?.protectedForest ? 0 : Math.min(1, 2.5 * e.forest / cap); };
export const crewed = (w, r, n) => Math.round(n * labour(w, r) / 10000);      // output of a trade that needs hands
export const wanted = (r, n) => Math.ceil(n * (r.population ?? 0) / 10000);     // what the same people use
const move = (w, from, to, n, why) => { if (n > 0) transferGold(w, from, to, n, why); return Math.max(0, n); };

function plan(w, r) {
  const d = demographics(r), c = conditions(w, r), purse = 'commons:' + r.id, bank = 'region:' + r.id, pop = r.population; d.purse ??= 0; d.housing ??= Math.ceil(pop * WORKS.startRoom);
  const hands = Math.floor(demographicCapacity(r).workers * WORKS.crewMax * (c.siege ? 0 : c.unrest >= 60 ? .5 : 1)), funds = Math.max(0, r.treasury - Math.floor(treasuryReserve(r) / 2)), timber = Math.max(0, (r.market?.wood ?? 0) - 50);
  const roadHands = Math.ceil(pop / WORKS.roadCrew), roadWood = wanted(r, 4), roads = hands >= roadHands && funds >= Math.ceil(roadHands / WORKS.handsPerGold) && timber >= roadWood && !!r.market;
  let crew = roads ? roadHands : 0, wood = roads ? roadWood : 0; const need = Math.max(0, Math.min(Math.ceil(pop * WORKS.homeRoom) - d.housing, Math.ceil(pop * .02)));
  const homes = Math.max(0, Math.min(need, Math.floor((hands - crew) / WORKS.handsPerHome), Math.floor(funds * WORKS.handsPerGold / WORKS.handsPerHome) - Math.ceil(crew / WORKS.handsPerHome), (timber - wood) * 2));
  crew += Math.ceil(homes * WORKS.handsPerHome); wood += Math.ceil(homes / 2);
  const better = roads && c.prosperous && r.treasury > treasuryReserve(r) && r.infrastructure < 80 && hands >= crew + roadHands; if (better) crew += roadHands;
  let canals = null; if (isArid(r)) { const have = r.irrigation ?? 0, dig = Math.ceil(pop / WORKS.canalCrew), keep = Math.ceil(dig / 2), can = n => hands >= crew + n && funds >= (crew + n) / WORKS.handsPerGold && timber >= wood + Math.ceil(roadWood / 2);
    canals = have < ARID.most && can(dig) ? 'dug' : can(keep) ? 'kept' : 'silting'; if (canals !== 'silting') { crew += canals === 'dug' ? dig : keep; wood += Math.ceil(roadWood / 2); } r.irrigation = Math.max(0, Math.min(ARID.most, have + (canals === 'dug' ? 2 : canals === 'kept' ? 0 : -1))); }
  const paid = move(w, bank, purse, Math.min(r.treasury, Math.ceil(crew / WORKS.handsPerGold)), 'public works wages'); if (wood) r.market.wood -= wood;
  d.housing += homes - Math.ceil(d.housing * (c.siege ? .005 : roads ? .0003 : .001));
  if (Number.isFinite(r.infrastructure)) r.infrastructure = Math.max(0, Math.min(100, r.infrastructure + (roads ? better || r.infrastructure < 60 ? 1 : 0 : -1)));
  d.builders = crew; d.works = {day: w.day, crew, homes, wanted: need, wood, paid, ...(canals ? {canals} : {}), roads: roads ? better ? 'improved' : 'kept' : 'neglected', why: roads && homes >= need ? null : c.siege ? 'the siege' : hands < roadHands ? 'too few hands' : funds < Math.ceil(roadHands / WORKS.handsPerGold) || homes < need && funds * WORKS.handsPerGold < need * WORKS.handsPerHome ? 'an empty treasury' : 'a shortage of timber'};
}
export function publicWorksTick(w) {
  if (w.day % 7 || w.worksDay === w.day) return; w.worksDay = w.day; const rich = {};
  for (const a of Object.values(w.actors)) if (isAutonomousNpc(a) && a.alive && a.gold > WORKS.keep + 50 && !isMinor(w, a) && !isCaptive(w, a.id)) (rich[a.regionId] ??= []).push(a);
  // Commanders of flesh and blood pay their own men (world.js). A crown's standing levy is kept by the kingdom that raised it.
  const paidByOthers = {}; for (const a of Object.values(w.actors)) if (a.alive && ['npc', 'player'].includes(a.kind)) for (const [id, n] of Object.entries(a.recruitOrigins ?? {})) paidByOthers[id] = (paidByOthers[id] ?? 0) + n;
  for (const r of Object.values(w.regions)) {
    const d = demographics(r), purse = 'commons:' + r.id, bank = 'region:' + r.id; d.purse ??= 0;
    // Landowners and masters hire the working people. Heavy taxes and disorder leave fewer willing to.
    const tax = r.tax ?? 0; let budget = Math.floor(labour(w, r) / 160 * Math.max(0, 1 - Math.max(0, tax - 8) / 20) * ((r.unrest ?? 0) >= 60 ? .5 : 1)), hired = 0;
    for (const a of (rich[r.id] ?? []).sort((x, y) => y.gold - x.gold || (x.id < y.id ? -1 : 1))) { if (hired >= budget) break; hired += move(w, 'actor:' + a.id, purse, Math.min(budget - hired, Math.floor((a.gold - WORKS.keep) * WORKS.hire)), 'hired labour'); }
    const taxed = move(w, purse, bank, Math.floor(d.purse * tax / 100), 'tax on the common people'), spent = move(w, purse, bank, Math.min(Math.floor(d.purse * WORKS.spend), wanted(r, 1000)), 'market purchases by the people');
    const levy = Math.max(0, (r.mobilizedPopulation ?? 0) - (paidByOthers[r.id] ?? 0)), owed = Math.ceil(levy / WORKS.soldiersPerGold), mustered = move(w, bank, purse, Math.min(r.treasury, owed), 'pay of the levy');
    d.week = {day: w.day, hired, taxed, spent, ...(owed ? {levy, mustered, unpaid: owed - mustered} : {})}; if (w.day % 28 === 0) plan(w, r);
  }
}
export function worksReport(w, r) {
  const d = demographics(r), cap = demographicCapacity(r), pop = r.population;
  return {workforce: {ordinary: cap.farmhands, builders: cap.builders, soldiers: d.adults - cap.workers, recruitable: cap.recruitable}, output: {food: dailyHarvest(w, r), eaten: r.foodDemand ?? 0, wood: timberCut(w, r), iron: crewed(w, r, 2)}, recruitCost: Math.round(100 / ORDINARY * harvestRate(r) * yieldOf(r) / 100 * peace(w, r)),
    irrigation: isArid(r) ? r.irrigation ?? 0 : null, budget: r.budget ? {weekly: r.budget.weekly, surplus: r.budget.surplus} : null, trade: r.trade ?? null,
    housing: d.housing ? {room: d.housing, free: d.housing - pop} : null, infrastructure: r.infrastructure ?? null, works: d.works ?? null, purse: d.purse ?? 0, week: d.week ?? null, treasury: r.treasury, disturbed: peace(w, r) < 1};
}
