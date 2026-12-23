// What a lord does between wars (Sprint 141, phase 4): a weekly household budget, works on roads, bridges and walls, and answers to
// the people who come with a petition. Offices are castles.js and governance.js; this only uses the people already in them.
//  - Every coin comes from the treasury (or the lord's own purse for their own land) and goes to the working people. Timber comes from
//    the kingdom's market. A week that cannot be paid for is a week without progress. Nothing is made up.
//  - A petition is brought by a real inhabitant about something true on that day. Granting it does the thing asked.
//  - RIGHT OF ABSENCE: a petition an absent player never saw lapses without blame, unless their own steward may answer for them.
//  - Works change r.infrastructure only. Travel times, routes and the map do not change (docs/lordship.md has the proposed contract).
import {transferGold} from './integration.js';
import {demographics, demographicCapacity} from './demography.js';
import {treasuryReserve, treasuryGoal} from './public-finance.js';
import {affordableLot, marketQuote} from './market-price.js';
import {isAutonomousNpc, isMinor, isCaptive, adjustTrust} from './society-common.js';
import {characterAbsent, controllingAccount} from './absence.js';
import {residenceOf} from './settlement-view.js';
import {hiddenHeirs} from './heir-privacy.js';
import {displayName} from './npc-identity.js';
import {draw} from './variation.js';

// Provisional balance for Nicholas and Sid. gold and wood: the whole work. weeks: at full pay. gain: road condition (0-100) when done.
export const PROJECTS = Object.freeze({
  road: {title: 'Road repair', gold: 160, wood: 40, weeks: 8, gain: 6}, bridge: {title: 'Bridge', gold: 300, wood: 100, weeks: 12, gain: 8}, walls: {title: 'Castle repairs', gold: 120, wood: 30, weeks: 6, condition: 30}});
export const BUDGET_LINES = Object.freeze({watch: 'Patrols on the roads', repairs: 'Castle repairs', relief: 'Bread for the hungry'});
export const LORDSHIP = Object.freeze({lineMax: 60, petitionDays: 21, every: 28, hungry: 14, heavyTax: 12, robbers: 40, badRoads: 45, stalledWeeks: 8, watch: 12, kept: 60});
const need = (ok, why) => { if (!ok) throw Error(why); };
const state = w => w.lordship ??= {serial: 0, projects: {}, budgets: {}, petitions: {}, history: []};
const places = w => w.geography?.places ?? {};
const clamp = n => Math.max(0, Math.min(100, n));
const log = (w, event, detail) => { const s = state(w); s.history.push({day: w.day, event, ...detail}); if (s.history.length > 200) s.history.shift(); };
const spare = r => Math.max(0, r.treasury - Math.floor(treasuryReserve(r) / 2)); // what may be spent without touching the reserve
const pay = (w, from, region, n, why) => { demographics(w.regions[region]).purse ??= 0; transferGold(w, from, 'commons:' + region, n, why); };
const ruled = (w, id) => Object.values(w.regions).filter(r => r.owner === id);
const able = (w, id) => { const a = w.actors[id]; return !!a?.alive && (a.kind === 'authority' || !isMinor(w, a)) && !isCaptive(w, id); }; // crowns have no recorded age
const activeWork = (w, region) => Object.values(w.lordship?.projects ?? {}).filter(p => p.region === region && ['building', 'waiting'].includes(p.status));
const stewardFor = (w, r) => { const x = w.governance?.appointments?.[r.id]; return x?.status === 'active' && x.ruler === r.owner && able(w, x.advisor) && w.actors[x.advisor].regionId === r.id ? x : null; };
const captains = (w, r) => Object.entries(w.castles ?? {}).filter(([p, c]) => places(w)[p]?.region === r.id && c.posts.captain?.arrives <= w.day && w.actors[c.posts.captain.id]?.alive).map(([, c]) => w.actors[c.posts.captain.id]);

// ---- Works
export function projectBlock(w, id, kind, place) {
  const p = places(w)[place], r = w.regions[p?.region], P = Object.hasOwn(PROJECTS, String(kind)) ? PROJECTS[kind] : null;
  if (!P) return 'Choose a road, a bridge or castle walls'; if (!r) return 'Choose a place'; if (!able(w, id)) return 'You cannot give orders now';
  if (r.owner !== id && p.owner !== id) return 'Only the ruler of this kingdom or the owner of this land may order works here';
  if (kind === 'bridge' && p.terrain !== 'river') return 'There is no river to bridge at ' + p.name;
  if (kind === 'walls' && (p.type !== 'fortress' || !w.castles?.[place])) return 'Choose a castle with a household to oversee the repairs';
  if (Object.values(w.lordship?.projects ?? {}).some(x => x.place === place && x.kind === kind && (['building', 'waiting'].includes(x.status) || kind === 'bridge' && x.status === 'done'))) return kind === 'bridge' ? 'That crossing already has its bridge' : 'That work is already under way';
  if (activeWork(w, r.id).length >= 2) return 'The kingdom has hands for two works at a time';
  if (w.sieges?.[r.id]) return 'Nobody can build while the kingdom is under siege';
  const week = Math.ceil(P.gold / P.weeks); if ((r.owner === id ? spare(r) : w.actors[id].gold ?? 0) < week) return 'There is not enough gold for the first week (' + week + ')';
  return null;
}
export function orderProject(w, id, {kind, place, petition = null}) {
  const why = projectBlock(w, id, kind, place); need(!why, why); const s = state(w), p = places(w)[place], r = w.regions[p.region], x = {id: 'work-' + ++s.serial, kind, place, region: r.id, by: id, payer: r.owner === id ? 'region:' + r.id : 'actor:' + id, day: w.day, week: 0, weeks: PROJECTS[kind].weeks, paid: 0, wood: 0, status: 'building', stalled: 0, ...(petition ? {petition} : {})};
  s.projects[x.id] = x; log(w, 'work ordered', {work: x.id, kind, place, by: id}); return x;
}
function abandon(w, x, why) {
  x.status = 'abandoned'; x.ended = w.day; x.why = why; log(w, 'work abandoned', {work: x.id, kind: x.kind, place: x.place, by: x.by, why});
  const q = state(w).petitions[x.petition]; if (q && w.actors[q.from]?.alive) { q.status = 'broken'; adjustTrust(w, q.from, x.by, -15); w.regions[x.region].unrest = clamp((w.regions[x.region].unrest ?? 0) + 2); } // a promise that came to nothing
}
function workWeek(w, x) {
  const r = w.regions[x.region], P = PROJECTS[x.kind], own = x.payer.startsWith('actor:'), lord = w.actors[x.by];
  if (own ? !lord?.alive || places(w)[x.place]?.owner !== x.by : r.owner !== x.by) return abandon(w, x, 'the land changed hands');
  const gold = Math.ceil(P.gold * (x.week + 1) / P.weeks) - x.paid, wood = Math.ceil(P.wood * (x.week + 1) / P.weeks) - x.wood;
  const why = w.sieges?.[r.id] ? 'the siege' : (own ? lord.gold : spare(r)) < gold ? 'no gold to pay the crew' : (r.market?.wood ?? 0) < wood ? 'no timber' : demographicCapacity(r).workers < gold * 4 ? 'too few hands' : null;
  if (why) { x.status = 'waiting'; x.why = why; if (++x.stalled >= LORDSHIP.stalledWeeks) abandon(w, x, why); return; }
  pay(w, x.payer, r.id, gold, 'works: ' + x.kind); r.market.wood -= wood; x.paid += gold; x.wood += wood; x.week++; x.status = 'building'; x.stalled = 0; delete x.why;
  if (x.week < x.weeks) return;
  x.status = 'done'; x.ended = w.day; log(w, 'work finished', {work: x.id, kind: x.kind, place: x.place, by: x.by});
  if (P.gain) r.infrastructure = clamp((r.infrastructure ?? 0) + P.gain); else if (w.castles?.[x.place]) w.castles[x.place].condition = clamp(w.castles[x.place].condition + P.condition);
  const q = state(w).petitions[x.petition]; if (q) { q.kept = w.day; if (w.actors[q.from]?.alive) adjustTrust(w, q.from, x.by, 10); }
}

// ---- The household budget: gold a week on each line, never out of the reserve.
export function setBudget(w, id, region, b = {}) {
  const r = w.regions[region]; need(r?.owner === id && able(w, id), 'Only the ruler of this kingdom sets its household budget'); const next = {by: id, day: w.day, delegate: b.delegate === true};
  for (const k of Object.keys(BUDGET_LINES)) { const n = b[k] ?? 0; need(Number.isSafeInteger(n) && n >= 0 && n <= LORDSHIP.lineMax, 'Each line takes between 0 and ' + LORDSHIP.lineMax + ' gold a week'); next[k] = n; }
  return state(w).budgets[region] = next;
}
function relief(w, r, most) { const n = affordableLot(r, 'food', Math.min(r.market?.food ?? 0, 1e4), Math.min(most, spare(r))); if (!n) return 0; const cost = marketQuote(r, 'food', n); pay(w, 'region:' + r.id, r.id, cost, 'bread for the hungry'); r.market.food -= n; r.foodSupply += n; return cost; }
function budgetWeek(w, r, b) {
  const did = {day: w.day};
  if (b.watch && spare(r) >= b.watch) { const c = captains(w, r); // men paid to ride the roads need somebody to lead them
    if (!c.length) did.watch = 'no captain to lead them'; else { pay(w, 'region:' + r.id, r.id, b.watch, 'road patrols'); const n = Math.floor(b.watch / LORDSHIP.watch) + (Math.max(...c.map(a => a.leadership ?? 50)) >= 70 ? 1 : 0); r.banditStrength = Math.max(5, (r.banditStrength ?? 0) - Math.min(4, n)); did.watch = b.watch; } }
  if (b.repairs) { const worst = Object.entries(w.castles ?? {}).filter(([p, c]) => places(w)[p]?.region === r.id && c.condition < 100).sort((x, y) => x[1].condition - y[1].condition || (x[0] < y[0] ? -1 : 1))[0], points = worst ? Math.min(100 - worst[1].condition, Math.floor(Math.min(b.repairs, spare(r)) / 5), r.market?.wood ?? 0) : 0;
    if (points > 0) { pay(w, 'region:' + r.id, r.id, points * 5, 'castle repairs'); r.market.wood -= points; worst[1].condition += points; did.repairs = points * 5; } }
  if (b.relief && r.foodSupply < LORDSHIP.hungry * r.foodDemand) did.relief = relief(w, r, b.relief);
  b.last = did;
}

// ---- Petitions
const REASONS = {
  bread: {when: (w, r) => r.foodDemand > 0 && r.foodSupply < LORDSHIP.hungry * r.foodDemand && (r.market?.food ?? 0) > 0, text: 'Bread is running out. Buy food from the market for those who have none.', cost: 60},
  tax: {when: (w, r) => (r.tax ?? 0) > LORDSHIP.heavyTax, text: 'The tax is more than we can carry. Lower it by two parts in a hundred.', cost: 0},
  robbers: {when: (w, r) => (r.banditStrength ?? 0) >= LORDSHIP.robbers && captains(w, r).length > 0 && !(w.lordship?.budgets[r.id]?.watch > 0), text: 'Robbers hold the roads. Pay for patrols.', cost: 24},
  feud: {when: (w, r) => !!feudIn(w, r), text: 'There is bad blood between two who are sworn to you. Settle it before it turns to steel.', cost: 40},
  faction: {when: (w, r) => !!factionIn(w, r), text: 'Many of us are of one mind and will not be put off. Hear us, and give something for it.', cost: 40},
  roads: {when: (w, r) => (r.infrastructure ?? 100) < LORDSHIP.badRoads && !activeWork(w, r.id).some(x => x.kind === 'road'), text: 'The road by our homes is failing. Have it repaired.', cost: 20},
};
// An interest faction the kingdom's troubles have really gathered (legacy.js): people who want the same thing and say so together.
const WANTS = Object.freeze({security: 'safety in their own homes', wealth: 'food and a fair share', influence: 'a voice in how the land is ruled'});
const factionIn = (w, r) => Object.values(w.factions ?? {}).filter(f => f.region === r.id && f.status === 'active').sort((x, y) => y.members.length - x.members.length || (x.goal < y.goal ? -1 : 1))[0] ?? null;
// Granting it is remembered by every member; so is turning them away, and a sworn member takes it hardest.
function heedFaction(w, q, r, accept) {
  for (const id of q.members ?? []) { if (!w.actors[id]?.alive || id === r.owner) continue; adjustTrust(w, id, r.owner, accept ? 4 : -4); const f = w.fealty?.[id]; if (f?.lord === r.owner) f.loyalty = clamp((f.loyalty ?? 50) + (accept ? 3 : -6)); }
  r.unrest = clamp((r.unrest ?? 0) + (accept ? -2 : 2));
}
// Two of a ruler's own sworn people, at home in this kingdom, whom the world already counts as rivals.
function feudIn(w, r) {
  const hidden = hiddenHeirs(w, null), sworn = id => w.fealty?.[id]?.lord === r.owner && w.actors[id]?.alive && w.actors[id].regionId === r.id && !hidden.has(id) && !isMinor(w, w.actors[id]) && !isCaptive(w, id) && isAutonomousNpc(w.actors[id]);
  return Object.values(w.social ?? {}).filter(e => e.type === 'rival' && sworn(e.a) && sworn(e.b)).sort((x, y) => x.affinity - y.affinity || (x.a + x.b < y.a + y.b ? -1 : 1))[0] ?? null;
}
// The lord's judgement: gold to both and the quarrel closed, or one side upheld and the other left to remember it.
function judge(w, q, favour) {
  const r = w.regions[q.region], edge = w.social?.[JSON.stringify([q.from, q.against].sort())], loyal = (id, n) => { const f = w.fealty?.[id]; if (f) f.loyalty = clamp((f.loyalty ?? 50) + n); };
  if (!favour) { for (const id of [q.from, q.against]) { pay(w, 'region:' + r.id, r.id, REASONS.feud.cost / 2, 'a feud settled'); transferGold(w, 'commons:' + r.id, 'actor:' + id, REASONS.feud.cost / 2, 'a feud settled'); loyal(id, 2); } if (edge) { edge.affinity = 0; edge.type = 'acquaintance'; } return; }
  const other = favour === q.from ? q.against : q.from; loyal(favour, 8); loyal(other, -12); adjustTrust(w, favour, r.owner, 8); adjustTrust(w, other, r.owner, -10); if (edge) edge.affinity = Math.max(-100, edge.affinity - 10); q.favour = favour;
}
const fact = (w, r, kind) => ({faction: factionIn(w, r) && factionIn(w, r).members.length + ' people seek ' + WANTS[factionIn(w, r).goal], feud: 'they will not sit at one table', bread: Math.floor(r.foodSupply / Math.max(1, r.foodDemand)) + ' days of food left', tax: 'tax stands at ' + r.tax + '%', robbers: 'robbers at ' + Math.round(r.banditStrength ?? 0) + ' of 100', roads: 'roads at ' + Math.round(r.infrastructure ?? 0) + ' of 100'})[kind];
function bring(w, r, secret) {
  const s = state(w), mine = Object.values(s.petitions).filter(q => q.region === r.id); if (mine.some(q => q.status === 'pending') || !w.actors[r.owner]?.alive) return;
  const kind = Object.keys(REASONS).find(k => REASONS[k].when(w, r) && !mine.some(q => q.kind === k && w.day - q.day < 4 * LORDSHIP.every)); if (!kind) return; // nobody asks the same thing every month
  const hidden = hiddenHeirs(w, null), folk = Object.values(w.actors).filter(a => a.alive && a.regionId === r.id && isAutonomousNpc(a) && !isMinor(w, a) && !isCaptive(w, a.id) && !hidden.has(a.id) && (a.rank ?? 0) < 3 && a.id !== r.owner && !w.travel?.[a.id] && !w.exploration?.journeys?.[a.id]).sort((a, b) => a.id < b.id ? -1 : 1); if (!folk.length) return;
  const band = kind === 'faction' ? factionIn(w, r) : null, voices = band ? folk.filter(a => band.members.includes(a.id)) : folk; if (!voices.length) return;
  const feud = kind === 'feud' ? feudIn(w, r) : null, from = feud ? w.actors[feud.a] : voices[Math.floor(draw(secret, w.day, r.id, 'petitioner') * voices.length)], id = 'petition-' + ++s.serial;
  s.petitions[id] = {id, kind, region: r.id, from: from.id, to: r.owner, place: residenceOf(w, from) ?? null, day: w.day, due: w.day + LORDSHIP.petitionDays, fact: fact(w, r, kind), status: 'pending', ...(feud ? {against: feud.b} : {}), ...(band ? {goal: band.goal, members: [...band.members]} : {})};
}
const roadPlace = (w, q) => places(w)[q.place]?.region === q.region ? q.place : Object.values(places(w)).find(p => p.region === q.region && p.type === 'village')?.id;
function answer(w, q, accept, by, limit = Infinity, favour = null) {
  const r = w.regions[q.region], R = REASONS[q.kind];
  if (favour) { need(q.kind === 'feud' && [q.from, q.against].includes(favour), 'Choose one of the two'); judge(w, q, favour); q.status = 'judged'; q.answered = w.day; q.by = by; log(w, 'petition judged', {petition: q.id, kind: q.kind, region: r.id, from: q.from, by}); return q; }
  if (accept) {
    need(R.cost <= limit && (q.kind === 'tax' || spare(r) >= R.cost), 'The treasury cannot bear it now');
    if (q.kind === 'bread') need((q.cost = relief(w, r, R.cost)) > 0, 'There is no food to be bought');
    if (q.kind === 'feud') judge(w, q, null);
    if (q.kind === 'faction') { pay(w, 'region:' + r.id, r.id, R.cost, 'a faction heard'); heedFaction(w, q, r, true); }
    if (q.kind === 'tax') r.tax = Math.max(0, r.tax - 2);
    if (q.kind === 'robbers') { const b = state(w).budgets[r.id] ??= {by: r.owner, day: w.day, watch: 0, repairs: 0, relief: 0, delegate: false}; b.watch = Math.max(b.watch, R.cost); }
    if (q.kind === 'roads') q.work = orderProject(w, r.owner, {kind: 'road', place: roadPlace(w, q), petition: q.id}).id;
    r.unrest = clamp((r.unrest ?? 0) - 2);
  } else { r.unrest = clamp((r.unrest ?? 0) + 1); if (q.kind === 'faction') heedFaction(w, q, r, false); }
  if (!accept && q.against) adjustTrust(w, q.against, r.owner, -6);
  q.status = accept ? 'granted' : 'refused'; q.answered = w.day; q.by = by; adjustTrust(w, q.from, r.owner, accept ? 6 : -6); log(w, 'petition ' + q.status, {petition: q.id, kind: q.kind, region: r.id, from: q.from, by}); return q;
}
// A ruler or steward without a player decides by nature and means.
const inclined = (w, id, r) => { const a = w.actors[id]; return (a?.personality?.compassion ?? 50) + ((r.unrest ?? 0) >= 45 ? 15 : 0) + (r.treasury > treasuryGoal(r) / 2 ? 10 : -10) >= 50; };
function decide(w, q, by, limit) { const r = w.regions[q.region]; try { return answer(w, q, inclined(w, by, r), by, limit); } catch { return answer(w, q, false, by); } }
function petitionDay(w, q) {
  const r = w.regions[q.region], close = why => { q.status = why; q.answered = w.day; };
  if (r.owner !== q.to || !w.actors[q.to]?.alive || !w.actors[q.from]?.alive) return close('lapsed');
  const player = !!controllingAccount(w, q.to) || w.actors[q.to].kind === 'player' || q.to === 'rowan';
  if (!player) { if (w.day - q.day >= 3) decide(w, q, q.to, Infinity); return; }
  const x = stewardFor(w, r); // the steward answers on the last day, within the limit the ruler gave them
  if (w.day >= q.due && state(w).budgets[r.id]?.delegate && x && isAutonomousNpc(w.actors[x.advisor])) { const before = r.treasury; decide(w, q, x.advisor, x.limit - x.spent); x.spent += Math.max(0, before - r.treasury); return; }
  if (w.day <= q.due) return;
  if (characterAbsent(w, q.to) || q.to === 'rowan') return close('lapsed'); // no blame for what they never saw
  close('ignored'); adjustTrust(w, q.from, q.to, -4); r.unrest = clamp((r.unrest ?? 0) + 1);
}

export function lordshipTick(w, secret) {
  const s = state(w); if (s.day === w.day) return; s.day = w.day;
  for (const q of Object.values(s.petitions)) if (q.status === 'pending') petitionDay(w, q);
  if (w.day % 7 === 0) {
    for (const x of Object.values(s.projects)) if (['building', 'waiting'].includes(x.status)) workWeek(w, x);
    for (const [id, b] of Object.entries(s.budgets)) { const r = w.regions[id]; if (!r || r.owner !== b.by) { delete s.budgets[id]; continue; } budgetWeek(w, r, b); }
  }
  if (w.day % LORDSHIP.every) return;
  for (const r of Object.values(w.regions)) {
    bring(w, r, secret); const a = w.actors[r.owner]; if (!a?.alive || a.id === 'rowan' || controllingAccount(w, a.id) || a.kind === 'player') continue;
    // A crown with gold to spare keeps its roads, and calls off patrols it no longer needs.
    const b = s.budgets[r.id]; if (b?.watch && r.banditStrength <= 15) b.watch = 0;
    if ((r.infrastructure ?? 100) < LORDSHIP.kept && r.treasury > treasuryGoal(r) / 2 && !activeWork(w, r.id).length) { const spot = Object.values(places(w)).filter(p => p.region === r.id && p.type === 'village'), pick = spot[Math.floor(draw(secret, w.day, r.id, 'road') * spot.length)]; if (pick && !projectBlock(w, a.id, 'road', pick.id)) orderProject(w, a.id, {kind: 'road', place: pick.id}); }
  }
  const old = o => Object.values(o).filter(x => x.answered || x.ended && x.status === 'abandoned').sort((x, y) => x.day - y.day); // finished works are kept: they are part of the land
  for (const q of old(s.petitions).slice(0, -60)) if (!Object.values(s.projects).some(x => x.petition === q.id && !x.ended)) delete s.petitions[q.id]; for (const x of old(s.projects).slice(0, -40)) delete s.projects[x.id];
}

// ---- Orders and the page
export function lordshipAction(w, id, b = {}) {
  need(able(w, id), 'You cannot give orders now');
  if (b.action === 'budget') { setBudget(w, id, b.region, b); return {message: 'The household budget is set.'}; }
  if (b.action === 'build') { const x = orderProject(w, id, b); return {message: PROJECTS[x.kind].title + ' at ' + places(w)[x.place].name + ' is ordered: ' + PROJECTS[x.kind].gold + ' gold over ' + x.weeks + ' weeks.', work: x.id}; }
  if (b.action === 'stop') { const x = typeof b.work === 'string' && Object.hasOwn(state(w).projects, b.work) ? state(w).projects[b.work] : null; need(x?.by === id && ['building', 'waiting'].includes(x.status), 'That is not a work of yours'); abandon(w, x, 'called off'); return {message: 'The work is called off. What was paid is spent.'}; }
  need(b.action === 'answer' && (typeof b.accept === 'boolean' || typeof b.favour === 'string'), 'Unknown order'); const q = typeof b.petition === 'string' && Object.hasOwn(state(w).petitions, b.petition) ? state(w).petitions[b.petition] : null;
  need(q?.status === 'pending' && q.to === id && w.regions[q.region].owner === id, 'No such petition awaits you'); answer(w, q, b.accept, id, Infinity, b.favour ?? null); return {message: b.favour ? 'You give judgement for ' + displayName(w, w.actors[b.favour]) + '.' : b.accept ? 'You grant it. ' + displayName(w, w.actors[q.from]) + ' will remember.' : 'You refuse ' + displayName(w, w.actors[q.from]) + '.'};
}
const work = (w, x) => ({id: x.id, kind: x.kind, title: PROJECTS[x.kind].title, place: x.place, placeName: places(w)[x.place]?.name, region: x.region, week: x.week, weeks: x.weeks, status: x.status, why: x.why ?? null});
// For rendering (Gravity): what stands or is being built in a place, seen by anyone there. Never who paid, or from what purse.
export const worksAt = (w, place) => Object.values(w.lordship?.projects ?? {}).filter(x => x.place === place && x.status !== 'abandoned').map(x => work(w, x));
export function lordshipView(w, id) {
  const s = w.lordship, name = x => w.actors[x] ? displayName(w, w.actors[x]) : null; if (!able(w, id)) return {domains: [], petitions: [], works: []};
  const local = w.exploration?.locations?.[id] ?? residenceOf(w, w.actors[id]);
  return {projects: PROJECTS, lines: BUDGET_LINES, lineMax: LORDSHIP.lineMax,
    domains: ruled(w, id).map(r => { const b = s?.budgets[r.id], all = Object.values(places(w)).filter(p => p.region === r.id), pick = f => all.filter(f).sort((x, y) => (y.id === local) - (x.id === local)).slice(0, 12).map(p => ({id: p.id, name: p.name})), x = stewardFor(w, r);
      return {id: r.id, name: r.name, treasury: r.treasury, spare: spare(r), roads: Math.round(r.infrastructure ?? 0), robbers: Math.round(r.banditStrength ?? 0), captains: captains(w, r).length, steward: x ? name(x.advisor) : null, budget: b ? {watch: b.watch, repairs: b.repairs, relief: b.relief, delegate: b.delegate, last: b.last ?? null} : null,
        sites: {road: pick(p => p.type === 'village'), bridge: pick(p => p.type === 'village' && !projectBlock(w, id, 'bridge', p.id)), walls: pick(p => p.type === 'fortress' && !!w.castles?.[p.id])}}; }),
    petitions: Object.values(s?.petitions ?? {}).filter(q => q.to === id && q.status === 'pending').map(q => ({id: q.id, kind: q.kind, from: {id: q.from, name: name(q.from)}, against: q.against ? {id: q.against, name: name(q.against)} : null, text: REASONS[q.kind].text, fact: q.fact, cost: REASONS[q.kind].cost, due: q.due, regionName: w.regions[q.region].name})),
    works: Object.values(s?.projects ?? {}).filter(x => x.by === id).slice(-12).map(x => ({...work(w, x), paid: x.paid, cost: PROJECTS[x.kind].gold}))};
}
