// Castle households: who runs a castle when no lord lives there, and who serves in it.
// The people are existing adults of the kingdom, moved into real posts; nobody is created and nobody holds two.
// A steward or castellan acts for the lord of the land. Ownership, governorship and command (geography) are never touched.
// w.castles[place] = {posts: {role: {id, since, arrives, by, wage, loyalty}}, vacant: {role: day}, stores, condition, history}
import {transferGold} from './integration.js';
import {residenceOf, presentAt} from './settlement-view.js';
import {planRoute} from './travel-network.js';
import {hiddenHeirs} from './heir-privacy.js';
import {isAutonomousNpc, isMinor, isCaptive, adjustTrust} from './society-common.js';
import {socialTrust} from './trust-store.js';
import {displayName, figureHint} from './npc-identity.js';
import {treasuryReserve, treasuryGoal} from './public-finance.js';

// Provisional balance for Nicholas and Sid. wage: gold a week.
export const POSTS = Object.freeze({
  steward: {title: 'Steward', wage: 3, trades: ['household', 'diplomat', 'scholar'], ambitions: ['influence', 'security'], skill: 'stewardship'},
  captain: {title: 'Captain of the guard', wage: 3, trades: ['soldier', 'swordsman'], ambitions: ['military_glory'], skill: 'leadership'},
  stablemaster: {title: 'Stablemaster', wage: 2, trades: ['explorer', 'farmer'], ambitions: ['security', 'wealth'], skill: 'insight'},
  servant: {title: 'Household servant', wage: 2, trades: ['household'], ambitions: ['family'], skill: 'diplomacy'},
});
export const ROLES = Object.keys(POSTS);
export const STORES_FULL = 40, VACANCY_DAYS = 14, STAFF_SHARE = 1 / 4, LEAVES_AT = 10;
// Enlisted guards: rank and file under the captain, in c.guards. A castle holds at most `most`; a household run by custom (no
// player lord) keeps up to `custom` when its kingdom can afford them and has people to spare. A player enlists their own.
// Every `patrol` guards on duty in a kingdom thin its bandits by one a week, down to `quiet`; guards also help hold the land in war.
export const GUARD = Object.freeze({title: 'Guard', wage: 2, most: 8, custom: 4, share: 1 / 10, patrol: 6, mostPatrol: 2, quiet: 10, trades: ['soldier', 'swordsman'], ambitions: ['military_glory', 'security'], skill: 'leadership'});
const need = (ok, why) => { if (!ok) throw Error(why); };
const places = w => w.geography?.places ?? {};
const castlesOf = (w, region) => Object.values(places(w)).filter(p => p.type === 'fortress' && p.region === region);
const clamp = n => Math.max(0, Math.min(100, n));
const touch = w => { w.castleRev = (w.castleRev ?? 0) + 1; }; // settlement-view.js rebuilds its seat table when this changes
const note = (c, day, event, detail = {}) => { c.history.push({day, event, ...detail}); if (c.history.length > 40) c.history.shift(); };

// The territorial authority the household answers to: the castle's own lord, its governor, or the ruler of the kingdom.
export function authorityOf(w, place) {
  const p = places(w)[place]; if (!p) return null;
  return [p.owner, p.governor, w.regions[p.region]?.owner].find(x => w.actors[x]?.alive) ?? null;
}
const isPlayer = a => !!a && (a.kind === 'player' || !!a.accountId);
const lordlyPlayer = (w, p) => isPlayer(w.actors[p.owner]) && w.actors[p.owner].alive; // the household would be paid from a player's own purse
export function residentLord(w, place) { const p = places(w)[place]; return [p?.owner, p?.governor].find(x => w.actors[x]?.alive && presentAt(w, x, place)) ?? null; }
export const titleOf = (w, place, role) => role === 'steward' && !residentLord(w, place) ? 'Castellan' : POSTS[role].title;
export function postOf(w, id) { for (const [place, c] of Object.entries(w.castles ?? {})) for (const role of ROLES) if (c.posts[role]?.id === id) return {place, role, ...c.posts[role]}; return null; }
export const guardsOf = (w, place) => (w.castles?.[place]?.guards ?? []).filter(g => w.actors[g.id]?.alive);
export function guardAt(w, id) { for (const [place, c] of Object.entries(w.castles ?? {})) if (c.guards?.some(g => g.id === id)) return place; return null; }
const atWork = (w, place, post) => !!post && post.arrives <= w.day && presentAt(w, post.id, place);
export const stewardOf = (w, place) => { const s = w.castles?.[place]?.posts.steward; return s && w.actors[s.id]?.alive ? s.id : null; };
// The steward who can receive guests now, for lodging.js.
export function hostingSteward(w, place) { const c = w.castles?.[place]; return c && atWork(w, place, c.posts.steward) ? c.posts.steward.id : null; }
export function guestBlock(w, place) {
  const c = w.castles?.[place], p = places(w)[place]; if (!c) return null;
  return w.sieges?.[p.region] ? 'The gates are shut while the land is under siege' : c.condition < 30 ? 'The guest chambers are in ruins' : c.stores < 1 ? 'The castle has no provisions to spare for guests' : null;
}
export function guestsFed(w, place, n) { const c = w.castles?.[place]; if (c) c.stores = Math.max(0, c.stores - n); }

// ---- Who can serve. One pass over the kingdom's people; anyone with another duty, command, office or journey is left where they are.
function pool(w, region) {
  const busy = new Set(hiddenHeirs(w, null)), add = x => { if (x) busy.add(x); };
  for (const p of Object.values(places(w))) { add(p.owner); add(p.governor); add(p.commander); }
  for (const r of Object.values(w.regions)) add(r.owner);
  for (const o of Object.values(w.geography?.offices ?? {})) add(o.holder);
  for (const x of Object.values(w.governance?.appointments ?? {})) if (['pending', 'active'].includes(x.status)) add(x.advisor);
  for (const x of Object.values(w.society?.employment?.contracts ?? {})) if (x.status === 'active') add(x.worker);
  for (const x of Object.keys(w.advancement?.jobs ?? {})) add(x);
  for (const f of Object.values(w.fiefdoms ?? {})) for (const x of f.lords ?? []) add(x);
  for (const x of [...Object.keys(w.battleCommand?.officers ?? {}), ...Object.keys(w.retinue?.away ?? {}), ...Object.keys(w.travel ?? {}), ...Object.keys(w.exploration?.journeys ?? {}), ...Object.keys(w.pledges ?? {}), ...Object.keys(w.intelligence?.agents ?? {})]) add(x);
  for (const m of Object.values(w.missions ?? {})) if (m.status === 'active') add(m.assignment?.actorId);
  for (const p of Object.values(w.estates?.records ?? {})) if (p.production) { add(p.production.worker); for (const x of p.production.hands ?? []) add(x); }
  for (const c of Object.values(w.castles ?? {})) { for (const role of ROLES) add(c.posts[role]?.id); for (const g of c.guards ?? []) add(g.id); }
  return Object.values(w.actors).filter(a => a.alive && a.regionId === region && isAutonomousNpc(a) && !isMinor(w, a) && a.age < 65 && (a.rank ?? 0) < 3 && !(a.soldiers > 0) && (a.health ?? 100) >= 50 && !a.retired && !isCaptive(w, a.id) && !busy.has(a.id));
}
export function suitability(a, role) {
  const P = role === 'guard' ? GUARD : POSTS[role], trade = Math.max(0, ...P.trades.map(t => a.professions?.[t]?.active ? 30 + Math.min(20, (a.professions[t].xp ?? 0) / 10) : 0));
  return trade + (a.military?.knighted && P.skill === 'leadership' ? 15 : 0) + (P.ambitions.includes(a.ambition) ? 15 : 0) + ((a[P.skill] ?? 50) - 50) / 2 + Math.min(10, (a.age - 18) / 3);
}
const kinOf = (w, a) => new Set([a?.spouse, ...(a?.parentIds ?? []), ...Object.values(w.actors).filter(x => x.alive && x.parentIds?.includes(a?.id)).map(x => x.id)].filter(Boolean));
const best = (list, role, extra = () => 0) => list.map(a => [suitability(a, role) + extra(a), a]).sort((x, y) => y[0] - x[0] || (x[1].id < y[1].id ? -1 : 1))[0]?.[1] ?? null;
function daysTo(w, a, place) { const from = w.exploration?.locations?.[a.id] ?? residenceOf(w, a); return !from || from === place ? 0 : planRoute(w, from, place, {mode: 'foot'})?.days ?? 1; }
function seat(w, place, role, a, by, founding = false) {
  const c = w.castles[place], old = postOf(w, a.id), barracks = guardAt(w, a.id);
  if (barracks) w.castles[barracks].guards = w.castles[barracks].guards.filter(g => g.id !== a.id); // a guard raised to a post
  if (old) { delete w.castles[old.place].posts[old.role]; w.castles[old.place].vacant[old.role] = w.day; }
  const arrives = founding || old?.place === place || barracks === place ? w.day : w.day + daysTo(w, a, place);
  c.posts[role] = {id: a.id, since: w.day, arrives, by, wage: POSTS[role].wage, loyalty: 50}; delete c.vacant[role];
  note(c, w.day, old?.place === place || barracks === place ? 'promoted' : founding ? 'in post' : 'appointed', {role, person: a.id, by}); touch(w);
}
function leave(w, place, role, why) { const c = w.castles[place], id = c.posts[role].id; delete c.posts[role]; c.vacant[role] = w.day; note(c, w.day, why, {role, person: id}); touch(w); return id; }

// First day: as many castles as the kingdom's people can really staff (never more than a quarter of those free to serve).
// Castles with a lord, governor or commander come first, then in order. The rest stay shut until there are people for them.
function found(w, region) {
  const free = new Set(pool(w, region).filter(a => !w.exploration?.locations?.[a.id])), all = castlesOf(w, region).filter(p => !w.castles[p.id] && !lordlyPlayer(w, p));
  const staffed = castlesOf(w, region).length - castlesOf(w, region).filter(p => !w.castles[p.id]).length, room = Math.floor((free.size + staffed * ROLES.length) * STAFF_SHARE / ROLES.length) - staffed;
  all.sort((p, q) => Number(!!(q.owner || q.governor || q.commander)) - Number(!!(p.owner || p.governor || p.commander)) || (p.id < q.id ? -1 : 1));
  for (const p of all.slice(0, Math.max(0, room))) {
    w.castles[p.id] = {posts: {}, vacant: {}, stores: 0, condition: 70, history: []};
    let family = new Set();
    for (const role of ROLES) {
      if (role === 'captain' && w.actors[p.commander]?.alive) continue; // the castle's own commander already leads its guard
      const a = best([...free], role, x => (family.has(x.id) ? 25 : 0)); if (!a) continue;
      seat(w, p.id, role, a, authorityOf(w, p.id), true); free.delete(a); if (role === 'steward') family = kinOf(w, a);
    }
    supply(w, p, w.castles[p.id], 2);
  }
}
function supply(w, p, c, days) { const r = w.regions[p.region], n = Math.min(STORES_FULL - c.stores, Math.max(0, Math.floor((r.foodSupply ?? 0) - days * (r.foodDemand ?? 0)))); if (n > 0) { r.foodSupply -= n; c.stores += n; } }

function enlist(w, place, a, by) {
  const c = w.castles[place]; (c.guards ??= []).push({id: a.id, since: w.day, arrives: w.day + daysTo(w, a, place), by, wage: GUARD.wage, loyalty: 50});
  note(c, w.day, 'enlisted', {role: 'guard', person: a.id, by}); touch(w);
}
// For work done in the ruler's name (royal-council.js): who could serve here, and enlisting one of them.
export const guardRecruits = (w, place) => recruits(w, places(w)[place]);
export function enlistGuard(w, place, id, by) { const p = places(w)[place], a = pool(w, p.region).find(x => x.id === id); need(a && (w.castles[place].guards?.length ?? 0) < GUARD.most, 'That person is not free to serve here'); enlist(w, place, a, by); }
function discharge(w, place, id, why) { const c = w.castles[place]; c.guards = c.guards.filter(g => g.id !== id); note(c, w.day, why, {role: 'guard', person: id}); touch(w); }
const custom = (w, p) => !lordlyPlayer(w, p) && !isPlayer(w.actors[authorityOf(w, p.id)]);
// Households run by custom take on one guard each at a time, while the treasury is comfortable and people can be spared.
function muster(w, region) {
  const r = w.regions[region]; if (r.treasury < treasuryGoal(r) / 2 || w.sieges?.[region]) return;
  const mine = Object.entries(w.castles).filter(([p]) => places(w)[p]?.region === region).sort(([x], [y]) => x < y ? -1 : 1), free = new Set(pool(w, region).filter(a => !w.exploration?.locations?.[a.id]));
  let room = Math.floor(free.size * GUARD.share);
  for (const [place, c] of mine) {
    const p = places(w)[place]; if (room < 1 || !custom(w, p) || (c.guards?.length ?? 0) >= GUARD.custom) continue;
    const a = best([...free], 'guard'); if (!a) break; enlist(w, place, a, authorityOf(w, place)); free.delete(a); room--;
  }
}
// What the guards of a kingdom do for it each week: those on duty, outside besieged land, patrol the roads.
function patrols(w) {
  for (const r of Object.values(w.regions)) {
    if (w.sieges?.[r.id] || !(r.banditStrength > GUARD.quiet)) continue;
    const n = Object.entries(w.castles).reduce((s, [place, c]) => s + (places(w)[place]?.region === r.id ? (c.guards ?? []).filter(g => atWork(w, place, g)).length : 0), 0);
    r.banditStrength = Math.max(GUARD.quiet, r.banditStrength - Math.min(GUARD.mostPatrol, Math.floor(n / GUARD.patrol)));
  }
}

// A vacancy is filled from within first: seniority, fitness, and the family of whoever held the post before.
function succeed(w, place, role) {
  const c = w.castles[place], last = [...c.history].reverse().find(h => h.role === role && h.person)?.person, family = last ? kinOf(w, w.actors[last]) : new Set();
  const inside = role === 'steward' ? ROLES.slice(1).map(r => c.posts[r]).filter(p => p && p.arrives <= w.day).map(p => w.actors[p.id]).filter(a => a?.alive) : [];
  const years = a => { const p = postOf(w, a.id); return p ? 20 + Math.min(20, (w.day - p.since) / 90) + (p.loyalty - 50) / 5 : 0; };
  const ranks = role === 'captain' ? guardsOf(w, place).filter(g => g.arrives <= w.day).map(g => w.actors[g.id]) : []; // the guard raises its own captain
  const pick = best([...inside, ...ranks, ...pool(w, places(w)[place].region)], role, a => years(a) + (ranks.includes(a) ? 20 : 0) + (family.has(a.id) ? 15 : 0)); if (!pick) return null;
  for (const a of inside) if (a !== pick && ['influence', 'military_glory'].includes(a.ambition)) { const p = postOf(w, a.id); w.castles[p.place].posts[p.role].loyalty = clamp(p.loyalty - 5); } // passed over
  seat(w, place, role, pick, authorityOf(w, place)); return pick.id;
}

export function castleTick(w) {
  if (!w.geography || w.castleDay === w.day) return; w.castleDay = w.day; w.castles ??= {};
  if (w.day % 28 === 0 || w.castleFounded === undefined) { for (const r of Object.values(w.regions)) { found(w, r.id); muster(w, r.id); } w.castleFounded ??= w.day; }
  if (w.day % 7 === 0) patrols(w);
  for (const [place, c] of Object.entries(w.castles)) {
    const p = places(w)[place], r = w.regions[p?.region]; if (!r) continue;
    for (const role of ROLES) { const q = c.posts[role], a = q && w.actors[q.id];
      if (q && (!a?.alive || a.regionId !== p.region || isPlayer(a))) leave(w, place, role, a?.alive ? 'left the kingdom' : 'died in service');
      else if (q && q.arrives === w.day && w.exploration?.locations?.[q.id] && !w.exploration.journeys?.[q.id]) delete w.exploration.locations[q.id]; } // home is now the castle
    for (const g of [...c.guards ?? []]) { const a = w.actors[g.id];
      if (!a?.alive || a.regionId !== p.region || isPlayer(a)) discharge(w, place, g.id, a?.alive ? 'left the kingdom' : 'died in service');
      else if (g.arrives === w.day && w.exploration?.locations?.[g.id] && !w.exploration.journeys?.[g.id]) delete w.exploration.locations[g.id]; }
    for (const role of ROLES) if (!c.posts[role] && (c.vacant[role] !== undefined) && w.day - c.vacant[role] >= (isPlayer(w.actors[authorityOf(w, place)]) ? VACANCY_DAYS : 3) && !lordlyPlayer(w, p)) succeed(w, place, role);
    if (w.day % 7) continue;
    const owner = p.owner && w.actors[p.owner]?.alive ? 'actor:' + p.owner : 'region:' + r.id;
    for (const role of ROLES) { const q = c.posts[role]; if (!q || q.arrives > w.day) continue;
      const funds = owner.startsWith('actor:') ? w.actors[p.owner].gold : r.treasury - Math.floor(treasuryReserve(r) / 2), paid = funds >= q.wage && owner !== 'actor:' + q.id;
      if (paid) transferGold(w, owner, 'actor:' + q.id, q.wage, 'castle household wages');
      q.loyalty = clamp(q.loyalty + (paid ? 1 : -4)); if (q.loyalty <= LEAVES_AT) leave(w, place, role, 'left unpaid'); }
    for (const g of [...c.guards ?? []]) { if (g.arrives > w.day) continue;
      const funds = owner.startsWith('actor:') ? w.actors[p.owner].gold : r.treasury - Math.floor(treasuryReserve(r) / 2), paid = funds >= g.wage && owner !== 'actor:' + g.id;
      if (paid) transferGold(w, owner, 'actor:' + g.id, g.wage, 'castle guard wages');
      g.loyalty = clamp(g.loyalty + (paid ? 1 : -4)); if (g.loyalty <= LEAVES_AT) discharge(w, place, g.id, 'left unpaid'); }
    c.stores = Math.max(0, c.stores - Math.ceil((c.guards?.length ?? 0) / 4));
    c.stores = Math.max(0, c.stores - 1); if (c.posts.steward) supply(w, p, c, 7);
    if (w.sieges?.[r.id]) c.condition = clamp(c.condition - 5);
    if (w.day % 28 === 0) { c.condition = clamp(c.condition - 1); if (c.posts.steward && c.condition < 100 && (r.market?.wood ?? 0) >= 100) { r.market.wood -= 2; c.condition = clamp(c.condition + 3); } }
  }
}

// ---- Orders from the authority, and a word with the household.
export function mayManage(w, id, place) {
  const p = places(w)[place], a = w.actors[id]; if (!p || p.type !== 'fortress' || !a?.alive || isMinor(w, a) || isCaptive(w, id)) return false;
  return p.owner === id || authorityOf(w, place) === id || Object.values(w.governance?.appointments ?? {}).some(x => x.region === p.region && x.status === 'active' && x.advisor === id && ['castellan', 'regent'].includes(x.office) && x.ruler === authorityOf(w, place));
}
export function castleAction(w, id, b = {}) {
  const p = places(w)[b.place]; need(p?.type === 'fortress', 'Choose a castle'); const name = x => displayName(w, w.actors[x]);
  if (b.action === 'speak') {
    const post = w.castles?.[p.id]?.posts[b.role]; need(typeof b.role === 'string' && Object.hasOwn(POSTS, b.role) && atWork(w, p.id, post), 'Nobody in that post is here now'); need(presentAt(w, id, p.id), 'Go to ' + p.name + ' to speak with the household');
    return {message: name(post.id) + ' speaks with you.', speaker: {id: post.id, name: name(post.id), role: titleOf(w, p.id, b.role)}, lines: account(w, p, b.role)};
  }
  need(mayManage(w, id, p.id), 'Only the lord of this land, or their castellan or regent, orders its household');
  need(w.actors[id].regionId === p.region && !w.travel?.[id], 'Be in the kingdom to give orders to this household');
  if (b.action === 'enlist') {
    need((w.castles?.[p.id]?.guards?.length ?? 0) < GUARD.most, p.name + ' has quarters for no more than ' + GUARD.most + ' guards');
    const a = typeof b.person === 'string' ? pool(w, p.region).find(x => x.id === b.person) : null; need(a, 'That person is not free to serve here');
    if (socialTrust(a, id) < 40) return {declined: true, message: name(a.id) + ' declines: they do not trust you enough to serve under you.'};
    (w.castles ??= {})[p.id] ??= {posts: {}, vacant: {}, stores: 0, condition: 70, history: []}; enlist(w, p.id, a, id);
    const g = w.castles[p.id].guards.at(-1); return {message: name(a.id) + ' enlists in the guard of ' + p.name + (g.arrives > w.day ? ' and arrives about day ' + g.arrives : '') + '. ' + g.wage + ' gold a week, paid by ' + (p.owner && w.actors[p.owner]?.alive ? name(p.owner) : 'the treasury of ' + w.regions[p.region].name) + '.'};
  }
  if (b.action === 'discharge') { need(w.castles?.[p.id]?.guards?.some(g => g.id === b.person), 'No such guard serves here'); discharge(w, p.id, b.person, 'discharged'); adjustTrust(w, b.person, id, -5); return {message: name(b.person) + ' leaves the guard.'}; }
  need(typeof b.role === 'string' && Object.hasOwn(POSTS, b.role), 'Choose a post');
  if (b.action === 'dismiss') { need(w.castles?.[p.id]?.posts[b.role], 'That post is empty'); const x = leave(w, p.id, b.role, 'dismissed'); adjustTrust(w, x, id, -10); return {message: name(x) + ' leaves the post of ' + POSTS[b.role].title.toLowerCase() + '. Unless you choose someone, the household ' + (lordlyPlayer(w, p) ? 'waits for your choice.' : 'fills it by custom after ' + VACANCY_DAYS + ' days.')}; }
  need(b.action === 'appoint', 'Unknown order'); const x = b.person, a = w.actors[x], c = w.castles?.[p.id], own = c && ROLES.some(r => c.posts[r]?.id === x);
  need(typeof x === 'string' && a && (own || guardAt(w, x) === p.id || pool(w, p.region).includes(a)), 'That person is not free to serve here'); need(c?.posts[b.role]?.id !== x, 'They already hold that post'); need(!c?.posts[b.role], 'Dismiss ' + (c?.posts[b.role] ? name(c.posts[b.role].id) : '') + ' first');
  if (socialTrust(a, id) < 40) return {declined: true, message: name(x) + ' declines: they do not trust you enough to serve in your household.'};
  (w.castles ??= {})[p.id] ??= {posts: {}, vacant: {}, stores: 0, condition: 70, history: []}; seat(w, p.id, b.role, a, id);
  const q = w.castles[p.id].posts[b.role]; return {message: name(x) + (own ? ' is promoted to ' : ' accepts the post of ') + POSTS[b.role].title.toLowerCase() + ' at ' + p.name + (q.arrives > w.day ? ' and arrives about day ' + q.arrives : '') + '. ' + q.wage + ' gold a week, paid by ' + (p.owner && w.actors[p.owner]?.alive ? name(p.owner) : 'the treasury of ' + w.regions[p.region].name) + '.'};
}
const HOPES = {wealth: 'I mean to put something by before I am old.', family: 'I hope to raise a family within these walls.', security: 'A dry roof and an honest wage are enough for me.', influence: 'I would like my counsel to carry further than this gate.', knowledge: 'I read whatever comes through the gate.', military_glory: 'I would sooner win a name in the field than count sacks.'};
// What each of them would truthfully say today: every line comes from the present state of the castle and the kingdom.
function account(w, p, role) {
  const c = w.castles[p.id], r = w.regions[p.region], lord = authorityOf(w, p.id), a = w.actors[c.posts[role].id], days = r.foodDemand > 0 ? Math.floor(r.foodSupply / r.foodDemand) : 0, out = [];
  if (role === 'steward') out.push('I keep ' + p.name + (lord ? ' for ' + displayName(w, w.actors[lord]) : '') + '. It is not mine, and I answer for every sack.', 'We have ' + c.stores + ' measures in the stores, and the walls are ' + (c.condition >= 75 ? 'sound' : c.condition >= 40 ? 'serviceable, though they want timber' : 'in a poor way') + '.', guestBlock(w, p.id) ? guestBlock(w, p.id) + '.' : 'There is a guest chamber, if you ask me for it.');
  if (role === 'captain') out.push(w.sieges?.[r.id] ? 'The land is under siege. Keep off the walls.' : r.unrest >= 60 ? 'The people are close to revolt. Do not travel alone.' : r.unrest >= 30 ? 'There is grumbling in the villages, no worse.' : 'The country is quiet.', (r.banditStrength ?? 0) >= 40 ? 'Bandits are strong on the roads this season.' : 'The roads are as safe as I have known them.');
  if (role === 'stablemaster') { const t = r.weather?.travel ?? 100; out.push(t < 100 ? 'The weather is slowing every rider. Allow more days than you think.' : 'The going is good. A sound horse will keep its pace.', 'Rest your mount here before a long road.'); }
  if (role === 'servant') out.push(days < 7 ? 'Bread is short in the villages. We count the loaves here too.' : 'There is bread enough, and that keeps a household civil.', c.posts.steward ? displayName(w, w.actors[c.posts.steward.id]) + ' runs a ' + (c.posts.servant.loyalty >= 50 ? 'fair house.' : 'mean house, between us.') : 'We are without a steward at present.');
  if (c.posts[role].loyalty < 35) out.push('My wages are late, and I will not wait forever.');
  out.push(HOPES[a.ambition] ?? HOPES.security); return out;
}
// For the page and for rendering (Gravity): real people, where they are now, and what the visitor may do.
export function castleView(w, id, place) {
  const p = places(w)[place], c = w.castles?.[place]; if (p?.type !== 'fortress') return null;
  const manage = mayManage(w, id, place), here = presentAt(w, id, place), hidden = hiddenHeirs(w, id), lord = authorityOf(w, place), who = x => ({id: x, name: displayName(w, w.actors[x])}), see = x => x && !hidden.has(x);
  const household = c ? ROLES.filter(r => c.posts[r] && w.actors[c.posts[r].id]?.alive && see(c.posts[r].id)).map(r => { const q = c.posts[r], a = w.actors[q.id], family = kinOf(w, a);
    return {role: r, title: titleOf(w, place, r), ...who(q.id), figure: figureHint(a), since: q.since, arrives: q.arrives > w.day ? q.arrives : null, present: atWork(w, place, q), kin: ROLES.map(k => c.posts[k]?.id).filter(k => k && family.has(k)).map(who), ...(manage ? {wage: q.wage, loyalty: q.loyalty, ambition: a.ambition ?? null} : {})}; }) : [];
  const guards = guardsOf(w, place).filter(g => see(g.id)).map(g => ({...who(g.id), figure: figureHint(w.actors[g.id]), since: g.since, arrives: g.arrives > w.day ? g.arrives : null, present: atWork(w, place, g), ...(manage ? {wage: g.wage, loyalty: g.loyalty} : {})}));
  return {place, name: p.name, guards, guardMost: GUARD.most, staffed: !!c, accountableTo: see(lord) ? who(lord) : null, residentLord: see(residentLord(w, place)) ? who(residentLord(w, place)) : null, commander: w.actors[p.commander]?.alive && see(p.commander) ? who(p.commander) : null, household, canSpeak: here, canManage: manage,
    ...(c && (here || manage) ? {condition: c.condition, stores: c.stores, storesFull: STORES_FULL, guests: guestBlock(w, place)} : {}),
    ...(manage ? {recruits: guards.length < GUARD.most ? recruits(w, p) : [], guardWage: GUARD.wage, vacant: ROLES.filter(r => !c?.posts[r]).map(r => ({role: r, title: POSTS[r].title, wage: POSTS[r].wage, candidates: candidates(w, p, r)})), history: (c?.history ?? []).slice(-8).reverse().map(h => ({day: h.day, event: h.event, title: h.role === 'guard' ? GUARD.title : POSTS[h.role]?.title ?? null, name: w.actors[h.person] ? displayName(w, w.actors[h.person]) : null}))} : {})};
}
const recruits = (w, p) => pool(w, p.region).map(a => [suitability(a, 'guard'), a]).sort((x, y) => y[0] - x[0] || (x[1].id < y[1].id ? -1 : 1)).slice(0, 8).map(([, a]) => ({id: a.id, name: displayName(w, a)}));
const candidates = (w, p, role) => [...ROLES.map(r => w.castles?.[p.id]?.posts[r]?.id).filter(Boolean).map(x => w.actors[x]), ...guardsOf(w, p.id).map(g => w.actors[g.id]), ...pool(w, p.region)].map(a => [suitability(a, role), a]).sort((x, y) => y[0] - x[0] || (x[1].id < y[1].id ? -1 : 1)).slice(0, 8).map(([, a]) => ({id: a.id, name: displayName(w, a), promotion: !!postOf(w, a.id) || guardAt(w, a.id) === p.id}));
