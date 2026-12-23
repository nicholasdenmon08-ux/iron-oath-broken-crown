// Where the kingdom's people live, and what its rulers may know of them.
// The many are counted by kingdom in demography.js (children, adults, elders). Here that same total is shared among real
// settlements, so the parts always add up to it: no settlement holds a person the kingdom does not count.
// Named characters are people of their own, never part of these numbers; soldiers are, as adults away from work.
// Cost depends on the number of settlements, not on the number of people: a million cost the same as ten thousand.
import {demographics, demographicCapacity, households, conditions} from './demography.js';
import {worksReport} from './public-works.js';

export const TYPE_WEIGHT = Object.freeze({city: 40, fiefdom: 6, village: 4, fortress: 3, religious: 2});
const CAPITAL = /-p0-c0-f0-city$/; // settlement-profile.js
const tables = new WeakMap();
function table(w, region) {
  const g = w.geography?.places; if (!g) return [];
  let t = tables.get(g);
  if (!t) { t = {}; for (const p of Object.values(g)) if (TYPE_WEIGHT[p.type]) (t[p.region] ??= []).push({id: p.id, weight: TYPE_WEIGHT[p.type] * (CAPITAL.test(p.id) ? 2 : 1)}); for (const l of Object.values(t)) l.sort((a, b) => a.id < b.id ? -1 : 1); tables.set(g, t); }
  return t[region] ?? [];
}
// Share a whole number out by weight; the odd ones go to the largest remainders. The parts add up exactly.
export function apportion(total, entries) {
  const sum = entries.reduce((s, [, x]) => s + x, 0), out = {}; if (!(sum > 0) || !(total > 0)) return out;
  let left = total; const parts = entries.map(([id, x]) => { const exact = total * x / sum, n = Math.floor(exact); left -= n; out[id] = n; return [id, exact - n]; });
  parts.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)); for (let i = 0; i < left; i++) out[parts[i % parts.length][0]]++;
  return out;
}
// Why people prefer one settlement to another inside a kingdom: work, a kept castle, a thriving or besieged capital.
export function placePull(w, r) {
  const work = {}, g = w.geography?.places ?? {}, c = conditions(w, r), pull = {};
  for (const e of Object.values(w.estates?.records ?? {})) if (e.production && g[e.place]?.region === r.id) { const at = TYPE_WEIGHT[g[e.place].type] ? e.place : g[e.place].parent; work[at] = (work[at] ?? 0) + .1; }
  for (const [place, k] of Object.entries(w.castles ?? {})) if (g[place]?.region === r.id && k.posts.steward && k.condition >= 50) { work[place] = (work[place] ?? 0) + .1; work[g[place].parent] = (work[g[place].parent] ?? 0) + .1; }
  for (const {id} of table(w, r.id)) pull[id] = 1 + Math.min(.4, work[id] ?? 0) + (g[id].type === 'city' && c.prosperous ? .1 : 0) - (c.siege && CAPITAL.test(id) ? .6 : 0);
  return pull;
}
// The settlements' populations now, reconciled with the kingdom's total. Reading never stores anything.
export function placePopulations(w, r) {
  const list = table(w, r.id), total = Math.max(0, Math.floor(r.population ?? 0)), had = r.demography?.places; if (!list.length) return {};
  if (!had) return {...Object.fromEntries(list.map(p => [p.id, 0])), ...apportion(total, list.map(p => [p.id, p.weight]))};
  const now = Object.fromEntries(list.map(p => [p.id, had[p.id] ?? 0])), sum = Object.values(now).reduce((s, n) => s + n, 0), diff = total - sum;
  if (diff > 0) { const pull = placePull(w, r); for (const [id, n] of Object.entries(apportion(diff, list.map(p => [p.id, Math.max(1, now[p.id]) * pull[p.id]])))) now[id] += n; }
  if (diff < 0) for (const [id, n] of Object.entries(apportion(-diff, Object.entries(now)))) now[id] -= n;
  return now;
}
export function populationTick(w) {
  if (w.day % 28 || w.populationDay === w.day || !w.geography) return; w.populationDay = w.day;
  for (const r of Object.values(w.regions)) {
    const d = demographics(r), list = table(w, r.id); if (!list.length) continue;
    const now = placePopulations(w, r), was = d.places ?? now, pull = placePull(w, r), total = r.population, weight = list.reduce((s, p) => s + p.weight, 0);
    const mean = list.reduce((s, p) => s + pull[p.id] * now[p.id], 0) / Math.max(1, total), cap = Object.fromEntries(list.map(p => [p.id, 3 * total * p.weight / weight]));
    const to = list.filter(p => pull[p.id] > mean + .02 && now[p.id] < cap[p.id]).map(p => [p.id, now[p.id] * (pull[p.id] - mean)]), from = list.filter(p => pull[p.id] <= mean && now[p.id] > 1).map(p => [p.id, now[p.id]]);
    const movers = to.length && from.length ? Math.floor(total * .001) : 0;
    if (movers) { for (const [id, n] of Object.entries(apportion(movers, from))) now[id] -= n; for (const [id, n] of Object.entries(apportion(movers, to))) now[id] += n; }
    d.changes = Object.fromEntries(list.map(p => [p.id, now[p.id] - (was[p.id] ?? 0)]).filter(([, n]) => n)); d.places = now; d.movedWithin = movers;
  }
}
export function placeView(w, place) {
  const p = w.geography?.places?.[place], r = w.regions?.[p?.region]; if (!r || !TYPE_WEIGHT[p.type]) return null;
  const change = r.demography?.changes?.[place] ?? 0; return {population: placePopulations(w, r)[place] ?? 0, change, trend: change > 0 ? 'growing' : change < 0 ? 'shrinking' : 'steady'};
}

// ---- One set of books: everybody counted once.
export function peopleAccount(w, r) {
  const d = demographics(r), cap = demographicCapacity(r), wounded = (d.wounded ?? []).reduce((s, v) => s + v.count, 0), soldiers = d.adults - cap.workers;
  const named = Object.values(w.actors).filter(a => a.alive && a.regionId === r.id && ['npc', 'player'].includes(a.kind)).length;
  return {counted: r.population, children: d.children, adults: d.adults, elders: d.elders, households: households(r), workers: cap.workers, soldiers, wounded: Math.min(wounded, soldiers), recruitable: cap.recruitable, named, everyone: r.population + named};
}
const sum = (l, k) => l.reduce((s, h) => s + (h[k] ?? 0), 0);
// What a ruler or steward is told of one kingdom. Also kept as the dated report of a distant holding (visibility.js).
export function populationReport(w, r) {
  const d = demographics(r), c = conditions(w, r), h = d.history ?? [], year = h.slice(-13), before = h.length > 13 ? h[h.length - 14].population : null;
  return {day: w.day, people: peopleAccount(w, r), state: c.state, food: {supply: Math.floor(r.foodSupply ?? 0), reserve: Math.floor(r.grainReserve ?? 0), demand: r.foodDemand ?? 0, days: c.days, secure: !c.shortage && c.days >= 14},
    month: h.at(-1) ?? null, year: year.length ? {months: year.length, births: sum(year, 'births'), deaths: sum(year, 'deaths'), marriages: sum(year, 'marriages'), arrived: sum(year, 'arrived'), left: sum(year, 'left'), fallen: sum(year, 'fallen'), change: before === null ? null : r.population - before} : null,
    trend: h.map(x => [x.day, x.population]), causes: {...(d.causes ?? {hunger: 0, sickness: 0, war: 0})}, tax: r.tax ?? 0, unrest: r.unrest ?? 0, ...worksReport(w, r)};
}
function authority(w, id, r) {
  const a = w.actors[id]; if (!a?.alive || !(a.age >= 18)) return null; if (r.owner === id) return 'ruler';
  const x = Object.values(w.governance?.appointments ?? {}).find(x => x.region === r.id && x.advisor === id && x.status === 'active' && x.ruler === r.owner && ['steward', 'regent', 'chancellor'].includes(x.office ?? 'steward')); return x ? x.office ?? 'steward' : null;
}
// For rulers and their appointed stewards only. In the kingdom they see it as it is; from afar, only what was last reported.
export function stewardshipView(w, id) {
  const a = w.actors[id]; if (!a) return [];
  return Object.values(w.regions).map(r => [r, authority(w, id, r)]).filter(([, as]) => as).map(([r, as]) => {
    const here = a.regionId === r.id && !w.travel?.[id], report = here ? populationReport(w, r) : w.holdingReports?.[id]?.[r.id]?.report?.people ?? null, now = here ? placePopulations(w, r) : {}, name = p => w.geography.places[p]?.name;
    const moved = Object.entries(here ? r.demography?.changes ?? {} : {}).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1));
    return {region: r.id, name: r.name, as, live: here, report, largest: Object.entries(now).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, 5).map(([p, n]) => ({id: p, name: name(p), population: n})),
      growing: moved.filter(([, n]) => n > 0).slice(0, 3).map(([p, n]) => ({id: p, name: name(p), change: n})), shrinking: moved.filter(([, n]) => n < 0).slice(-3).reverse().map(([p, n]) => ({id: p, name: name(p), change: n}))};
  });
}
