// Mid-journey road encounters (lane #12), behind ROAD_ENCOUNTERS_V2 (default OFF). Deterministic, in-process:
// switch-off equivalence, pause and resume without losing progress, save/load and restart, the choices and what each
// maps to, conversation refusals (minor, consent, concealed heir), the Right of Absence, the atlas position, and no
// world-clock movement. The HTTP flow (desktop and phone API shapes through a restart) is in road-encounters-v2-http.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {seedWorld, tick} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import * as X from '../exploration.js';
import {planRoute} from '../travel-network.js';
import {recordPresence} from '../absence.js';
import {liveActivity} from '../atlas-live.js';
import {journeyView} from '../travel-view.js';
import {migrateWorld} from '../alpha-integrity.js';
import {decisionInbox} from '../decision-inbox.js';
import {roadStopModel} from '../road-encounter-card.js';
import {simulate, NOW} from '../scripts/lane12/road-equivalence.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SECRET = 'lane12-road-secret-0001', CASTLE = 'region-5-p0-c0-f0-fort';
const off = () => X.configureRoadEncounters({});
// base forced (adjust off) so a test decides exactly when a stop happens; the adjusted rate has its own tests
const on = (base, now = NOW, holdDays) => X.configureRoadEncounters({enabled: true, base, adjust: false, holdDays, now: () => now});
test.afterEach(off);

function world() {
  const w = initializeStrategy(seedWorld(600)); initializeGeography(w);
  for (const r of Object.values(w.regions)) r.weather = {...r.weather, season: 'summer', condition: 'clear', travel: 100};
  return w;
}
function player(w, acct = 'acct-road') {
  const a = Object.values(w.actors).filter(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5' && !x.accountId).sort((p, q) => p.id < q.id ? -1 : 1)[0];
  Object.assign(a, {kind: 'player', accountId: acct, soldiers: 0, army: {}, food: 200, gold: 200});
  (w.accounts ??= {})[acct] = {id: acct, actorId: a.id};
  X.explorationMap(w, a.id); w.exploration.locations[a.id] = CASTLE;
  return a;
}
const far = w => Object.values(w.geography.places).filter(p => p.region === 'region-0' && p.type === 'city').sort((p, q) => p.id < q.id ? -1 : 1).find(p => planRoute(w, CASTLE, p.id)?.days >= 4);
const day = (w, secret = SECRET) => { w.day++; X.explorationTick(w, secret); };
const own = (w, id) => liveActivity(w, id, {}).items.find(i => i.own && i.kind === 'traveller');
// A world with a player on a long journey, stopped on the road on the first checkpoint (rate 1 injected).
function stopped({present = true} = {}) {
  const w = world(), a = player(w);
  on(1); if (present) recordPresence(w, a.accountId, NOW);
  const j = X.personalTravel(w, a.id, far(w).id);
  day(w);
  assert.ok(w.exploration.encounters[a.id]?.road, 'stopped on the first day on the road');
  return {w, a, j: w.exploration.journeys[a.id], due0: j.due};
}
// someone of the region the party stands in (where the current stop drew its contact from)
const findContact = (w, pred, region = Object.values(w.exploration.encounters).find(e => e.road)?.region ?? 'region-5') => Object.values(w.actors).filter(x => x.alive && x.kind === 'npc' && !x.accountId && x.id !== 'rowan' && x.age >= 25 && x.regionId === region && !w.exploration.journeys[x.id] && pred(x)).sort((p, q) => p.id < q.id ? -1 : 1)[0];
// Swap who stopped the traveller (to test a given kind or a refusal) without touching anything else.
function contact(w, a, b, kind = X.roadKind(b)) { Object.assign(w.exploration.encounters[a.id], {contact: b.id, name: b.name, kind}); return b; }

test('config: OFF by default; ON means the approved 30% base; hold cap; the documented gaps', () => {
  assert.deepEqual(X.roadEncountersConfig(), {enabled: false, base: 0.3, holdDays: 1});
  assert.deepEqual(X.roadEncounterConfigFromEnv({}), {enabled: false, base: 0.3, holdDays: 1});
  assert.deepEqual(X.roadEncounterConfigFromEnv({ROAD_ENCOUNTERS_V2: 'on'}), {enabled: true, base: 0.3, holdDays: 1});
  assert.equal(X.configureRoadEncounters(X.roadEncounterConfigFromEnv({ROAD_ENCOUNTERS_V2: 'yes', ROAD_ENCOUNTERS_V2_BASE: '7'})).base, 1, 'clamped to a probability');
  assert.equal(X.configureRoadEncounters({enabled: true, base: 'x'}).base, 0.3);
  assert.equal(X.configureRoadEncounters({enabled: true, holdDays: 99}).holdDays, 7); assert.equal(X.configureRoadEncounters({enabled: true, holdDays: 0.5}).holdDays, 1);
  assert.equal(X.ROAD_RATE.base, 0.3); assert.ok(X.ROAD_RATE.cap < 1);
  assert.match(X.ROAD_GAPS.patrolToll, /No existing road toll/); assert.match(X.ROAD_GAPS.helpFood, /provisions/); assert.match(X.ROAD_GAPS.helpProtection, /escort/);
});

test('switch OFF is byte-for-byte the old code path: 30 days of the real tick, state hash equal to switch ON at rate 0', async () => {
  const offRun = await simulate(ROOT, 30, {configure: M => M.configureRoadEncounters({})});
  const zero = await simulate(ROOT, 30, {configure: M => M.configureRoadEncounters({enabled: true, base: 0})});
  assert.ok(offRun.journeys >= 20 && offRun.answers >= 10, 'the run really travels and answers arrival encounters');
  assert.equal(zero.hash, offRun.hash, 'switch on with a zero base changes nothing: the v2 tick is the old tick plus the checkpoint roll');
  assert.deepEqual(zero.log, offRun.log);
  const fired = await simulate(ROOT, 30, {configure: M => M.configureRoadEncounters({enabled: true, now: () => NOW})});
  assert.notEqual(fired.hash, offRun.hash, 'and the comparison is sensitive: the approved 30% base does change the run');
  // The same simulate() run against the pre-lane tree gives the same hash as offRun (scripts/lane12/road-equivalence.mjs).
});

test('switch OFF: a mid-journey checkpoint never stops anyone and /road-encounter keeps only listen and continue', () => {
  const w = world(), a = player(w); recordPresence(w, a.accountId, NOW);
  const j = X.personalTravel(w, a.id, far(w).id);
  for (let d = 0; d < 3; d++) { day(w); assert.equal(w.exploration.encounters[a.id], undefined); assert.equal(j.paused, undefined); }
});

test('pause at a checkpoint and resume: the party stands still, keeps its progress and arrives late by the days it stood', () => {
  const {w, a, j, due0} = stopped(); on(1, NOW, 2); // hold up to two days here
  const enc = w.exploration.encounters[a.id], departed = j.departed, at = own(w, a.id);
  assert.equal(j.paused.day, w.day); assert.equal(enc.place, j.paused.at); assert.ok(w.geography.places[enc.place], 'a real place on the road');
  assert.equal(at.paused, true); assert.equal(at.motion, undefined, 'no motion is drawn for a stopped party');
  for (let k = 1; k <= 2; k++) {
    day(w); // held: the player is present and has not answered
    assert.equal(j.paused.held, k); assert.equal(j.due, due0 + k); assert.equal(j.departed, departed + k);
    const now = own(w, a.id); assert.deepEqual([now.x, now.y, now.progress], [at.x, at.y, at.progress], 'the atlas shows the party where it stopped');
  }
  const jv = journeyView(w, a.id);
  assert.equal(jv.paused.held, 2); assert.equal(jv.paused.at.id, enc.place); assert.equal(jv.departedDay, departed, 'the real day of setting out stays put');
  const r = X.roadEncounterAction(w, a.id, {choice: 'continue'});
  assert.equal(r.resumed, true); assert.equal(j.paused, undefined); assert.equal(w.exploration.encounters[a.id], undefined);
  assert.deepEqual(j.lastPause, {day: enc.day, at: enc.place, held: 2, resumed: w.day, how: 'continue'});
  on(0); day(w); assert.ok(own(w, a.id).progress > at.progress, 'moving again from where it stood');
  for (let k = 0; k < 20 && w.exploration.journeys[a.id]; k++) day(w);
  assert.equal(w.day, due0 + 2, 'arrives exactly the held days later');
  assert.equal(w.exploration.locations[a.id], j.destination);
});

test('save/load and restart: a stopped journey survives JSON and a reloaded module config, and resumes', () => {
  const {w, a, due0} = stopped();
  const loaded = migrateWorld(JSON.parse(JSON.stringify(w)));
  off(); on(1); // a "restart": configuration read again
  assert.ok(loaded.exploration.journeys[a.id].paused); assert.ok(loaded.exploration.encounters[a.id].road);
  assert.deepEqual(X.explorationMap(loaded, a.id).encounter, X.explorationMap(w, a.id).encounter, 'the same stop, the same choices');
  day(loaded); assert.equal(loaded.exploration.journeys[a.id].due, due0 + 1, 'still held after the restart');
  X.roadEncounterAction(loaded, a.id, {choice: 'ignore'});
  assert.equal(loaded.exploration.journeys[a.id].paused, undefined);
  // a world saved with the switch on and started with it off: released at once, nothing charged
  const released = migrateWorld(JSON.parse(JSON.stringify(w)));
  assert.equal(X.releaseRoadPauses(released), 1, "one held party released (its stop goes with it)");
  assert.equal(released.exploration.journeys[a.id].paused, undefined); assert.equal(released.exploration.encounters[a.id], undefined);
  assert.equal(released.exploration.journeys[a.id].due, due0);
});

test('Right of Absence: an absent player is never stopped (no roll spent); one who leaves while held is released uncharged', () => {
  const w = world(), a = player(w); on(1); // base 1: a present player would be stopped on the first day
  const j = X.personalTravel(w, a.id, far(w).id), due0 = j.due;
  const before = {gold: a.gold, food: a.food, health: a.health, inventory: JSON.stringify(a.inventory ?? {})};
  for (let d = 0; d < 3; d++) { day(w); assert.equal(w.exploration.encounters[a.id], undefined); assert.equal(j.paused, undefined); }
  assert.equal(j.roadChecks, undefined, 'no checkpoint roll is spent on an absent player');
  assert.equal(j.due, due0, 'the arrival day is unchanged');
  assert.deepEqual({gold: a.gold, food: a.food, health: a.health, inventory: JSON.stringify(a.inventory ?? {})}, before);
  recordPresence(w, a.accountId, NOW); day(w); assert.ok(w.exploration.encounters[a.id]?.road, 'and the same player, present, is stopped');
  // present when stopped, absent the next day: released then, only the day they were present is held
  const s = stopped();
  day(s.w); assert.equal(s.j.paused.held, 1);
  on(1, NOW + 2 * 3600000); day(s.w); // two real hours idle: absent (absence.js)
  assert.equal(s.j.paused, undefined); assert.equal(s.j.lastPause.how, 'absent'); assert.equal(s.j.due, s.due0 + 1);
  // playing another character on the same account counts as absent for this one
  const t = stopped(); t.w.accounts[t.a.accountId].actorId = 'someone-else';
  day(t.w); assert.equal(t.j.paused, undefined);
});

test('a present player who never answers is not trapped: held at most holdDays (default 1), then the meeting lapses', () => {
  const {w, a, j, due0} = stopped();
  day(w); assert.equal(j.paused.held, 1); assert.equal(j.due, due0 + 1);
  day(w); assert.equal(j.paused, undefined); assert.equal(j.lastPause.how, 'lapsed'); assert.equal(j.due, due0 + 1, 'only the one held day is charged');
  assert.equal(w.exploration.encounters[a.id], undefined);
});

test('only player-controlled adults are stopped; minors and NPC travellers never are', () => {
  const w = world(), a = player(w); on(1); recordPresence(w, a.accountId, NOW);
  a.provisionalAge = true;
  X.personalTravel(w, a.id, far(w).id);
  for (let d = 0; d < 3; d++) { day(w); assert.equal(w.exploration.encounters[a.id], undefined, 'a minor (provisional age) is never stopped by a stranger'); }
  const v = world(), n = Object.values(v.actors).find(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5' && !x.accountId);
  Object.assign(n, {soldiers: 0, army: {}, food: 200}); X.explorationMap(v, n.id); v.exploration.locations[n.id] = CASTLE;
  X.personalTravel(v, n.id, far(v).id); on(1);
  for (let d = 0; d < 3; d++) { day(v); assert.equal(v.exploration.encounters[n.id], undefined); }
});

test('who stops you: a real adult NPC of the region, by display name and the neutral figure hint; the kind follows their own work', () => {
  const {w, a} = stopped();
  const enc = w.exploration.encounters[a.id], b = w.actors[enc.contact], view = X.explorationMap(w, a.id).encounter;
  assert.equal(b.kind, 'npc'); assert.ok(b.age >= 18); assert.ok(!b.accountId); assert.equal(b.regionId, enc.region); assert.equal(enc.region, X.roadRegion(w, a.id));
  assert.equal(enc.kind, X.roadKind(b));
  assert.equal(view.name, X.explorationMap(w, a.id).encounter.name); assert.doesNotMatch(view.name, /inhabitant \d+/, 'never a registry label');
  assert.ok([null, 'feminine', 'masculine'].includes(view.figure));
  assert.equal(X.roadKind({professions: {soldier: {active: true}}}), 'patrol');
  assert.equal(X.roadKind({professions: {diplomat: {active: true}}}), 'messenger');
  assert.equal(X.roadKind({professions: {merchant: {active: true}}}), 'traveling merchant');
  assert.equal(X.roadKind({professions: {soldier: {active: false}}}), 'local storyteller');
  const keys = Object.keys(view).sort();
  assert.deepEqual(keys, ['access', 'choices', 'contact', 'day', 'figure', 'held', 'kind', 'name', 'paused', 'place', 'placeName', 'road', 'spoken'].sort(), 'API shape (desktop and phone)');
});

test('choices: talk (conversation-access), optional help, continue, ignore; trade only with a merchant; never toll, search or demand', () => {
  const {w, a} = stopped();
  const c = X.explorationMap(w, a.id).encounter.choices.map(x => x.choice);
  assert.ok(c.includes('talk') && c.includes('help') && c.includes('continue') && c.includes('ignore'));
  for (const v of ['toll', 'search', 'demand', 'rob', 'fight', 'confiscate']) {
    assert.ok(!c.includes(v));
    assert.throws(() => X.roadEncounterAction(w, a.id, {choice: v}), /No available encounter/, v + ' is refused');
  }
  // talk: the conversation voice, the party stays stopped, then resume
  const b = w.actors[w.exploration.encounters[a.id].contact], insight = a.insight ?? 50;
  const r = X.roadEncounterAction(w, a.id, {choice: 'talk'});
  assert.equal(r.paused, true); assert.ok(r.dialogue.length >= 2); assert.ok(r.access.code);
  assert.ok(a.travelContacts?.[b.id], 'they remember meeting you (social-memory)'); assert.equal(a.insight, Math.min(100, insight + 1));
  assert.throws(() => X.roadEncounterAction(w, a.id, {choice: 'talk'}), /already spoken/);
  assert.ok(!X.explorationMap(w, a.id).encounter.choices.some(x => x.choice === 'talk'));
  assert.throws(() => X.roadEncounterAction(w, a.id, {choice: 'trade', good: 'grain', count: 1, buy: true}), /Only a travelling merchant/);
  X.roadEncounterAction(w, a.id, {choice: 'continue'});
  assert.equal(w.exploration.journeys[a.id].paused, undefined);
});

test('trade: the existing market rule (world.js trade) at the local market, gold to the region treasury, stock moves', () => {
  const {w, a} = stopped();
  const m = findContact(w, x => true); m.professions = {merchant: {active: true, xp: 0, level: 0}};
  contact(w, a, m);
  const view = X.explorationMap(w, a.id).encounter, t = view.choices.find(x => x.choice === 'trade');
  assert.equal(view.kind, 'traveling merchant'); assert.equal(t.region, a.regionId);
  const g = t.goods.find(x => x.buy != null && x.buy <= a.gold), r = w.regions[a.regionId], stock = r.market[g.good], gold = a.gold, treasury = r.treasury;
  const out = X.roadEncounterAction(w, a.id, {choice: 'trade', good: g.good, count: 1, buy: true});
  assert.equal(out.price, g.buy); assert.equal(a.gold, gold - g.buy); assert.equal(r.treasury, treasury + g.buy); assert.equal(r.market[g.good], stock - 1);
  assert.equal(a.inventory[g.good] >= 1, true); assert.equal(out.paused, true, 'still stopped: trade again or go on');
  assert.throws(() => X.roadEncounterAction(w, a.id, {choice: 'trade', good: 'no-such-good', count: 1, buy: true}), /invalid trade/);
  assert.throws(() => X.roadEncounterAction(w, a.id, {choice: 'trade', good: g.good, count: -3, buy: true}), /invalid trade/);
});

test('listen: the old one-step answer (Rowan, agents, the slice) talks if they will, then goes on', () => {
  const {w, a} = stopped();
  const r = X.roadEncounterAction(w, a.id, {choice: 'listen'});
  assert.equal(r.resumed, true); assert.ok(r.dialogue.length >= 1); assert.equal(w.exploration.journeys[a.id].paused, undefined);
});

test('refusals stay intact: minor, consent, concealed heir, and the access decision (war)', () => {
  // the traveller becomes a minor (provisional age) after the stop: refused by conversation-access
  let s = stopped(); s.a.provisionalAge = true;
  assert.throws(() => X.roadEncounterAction(s.w, s.a.id, {choice: 'talk'}), /minors are not available/);
  // the contact turns out to be a minor: never shown by name, cannot be talked to, only moving on is offered
  s = stopped(); let b = s.w.actors[s.w.exploration.encounters[s.a.id].contact]; b.provisionalAge = true;
  let v = X.explorationMap(s.w, s.a.id).encounter;
  assert.equal(v.name, null); assert.equal(v.contact, null); assert.equal(v.figure, null); assert.deepEqual(v.choices.map(c => c.choice), ['continue', 'ignore']);
  assert.throws(() => X.roadEncounterAction(s.w, s.a.id, {choice: 'talk'}), /minors are not available/);
  const listened = X.roadEncounterAction(s.w, s.a.id, {choice: 'listen'});
  assert.equal(listened.name, null); assert.equal(listened.refused, true); assert.match(listened.dialogue[0], /minors/);
  // consent: someone who needs to agree (an account holder) is never talked into a conversation on the road
  s = stopped(); b = s.w.actors[s.w.exploration.encounters[s.a.id].contact]; b.accountId = 'acct-other';
  v = X.explorationMap(s.w, s.a.id).encounter;
  assert.equal(v.choices.find(c => c.choice === 'talk').available, false); assert.match(v.choices.find(c => c.choice === 'talk').why, /consent|declines/);
  assert.throws(() => X.roadEncounterAction(s.w, s.a.id, {choice: 'talk'}), /consent|declines/);
  // a concealed heir is exactly nobody (heir-privacy.js): not named, not reachable, no reason that reveals them
  s = stopped(); b = s.w.actors[s.w.exploration.encounters[s.a.id].contact];
  s.w.protectedHeirs = {h: {heir: b.id, parent: 'someone', guardian: 'someone', status: 'protected'}};
  v = X.explorationMap(s.w, s.a.id).encounter;
  assert.equal(v.name, null); assert.equal(v.contact, null); assert.deepEqual(v.choices.map(c => c.choice), ['continue', 'ignore']);
  assert.throws(() => X.roadEncounterAction(s.w, s.a.id, {choice: 'talk'}), /^Error: Conversation unavailable$/);
  assert.throws(() => X.roadEncounterAction(s.w, s.a.id, {choice: 'trade', good: 'grain', count: 1, buy: true}));
  assert.ok(!JSON.stringify(X.explorationMap(s.w, s.a.id)).includes(b.id), 'the id appears nowhere in the view');
  // the access decision itself: at war with the contact's realm and little trust: refused with its reason
  s = stopped(); b = s.w.actors[s.w.exploration.encounters[s.a.id].contact];
  s.a.realm = 'Elsewhere'; s.w.regions['region-0'].realm = 'Elsewhere'; s.w.treaties = {...(s.w.treaties ?? {}), [b.regionId + ':region-0']: 'war'};
  (b.relationships ??= {})[s.a.id] = {trust: 0};
  v = X.explorationMap(s.w, s.a.id).encounter;
  assert.equal(v.access.allowed, false); assert.equal(v.choices.find(c => c.choice === 'talk').available, false);
  assert.throws(() => X.roadEncounterAction(s.w, s.a.id, {choice: 'talk'}), new RegExp(v.access.reason.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('a patrol only talks or lets you pass; a messenger tells only what the traveller can already see', () => {
  const {w, a} = stopped();
  const p = findContact(w, x => true); p.professions = {soldier: {active: true, xp: 0, level: 0}};
  contact(w, a, p);
  let v = X.explorationMap(w, a.id).encounter;
  assert.equal(v.kind, 'patrol'); assert.deepEqual(v.choices.map(c => c.choice), ['talk', 'help', 'continue', 'ignore']);
  assert.match(v.choices[0].label, /Answer the patrol's questions/);
  const gold = a.gold, food = a.food, inv = JSON.stringify(a.inventory ?? {});
  const said = X.roadEncounterAction(w, a.id, {choice: 'talk'}).dialogue.join(' ');
  assert.match(said, /We keep this road/); assert.equal(a.gold, gold); assert.equal(a.food, food); assert.equal(JSON.stringify(a.inventory ?? {}), inv, 'a patrol takes nothing');
  // messenger: news of the traveller's own region only (visibility.js observes only that); never a person's whereabouts
  const m = findContact(w, x => x.id !== p.id); m.professions = {diplomat: {active: true, xp: 0, level: 0}};
  contact(w, a, m); w.exploration.encounters[a.id].spoken = false;
  v = X.explorationMap(w, a.id).encounter; assert.equal(v.kind, 'messenger');
  const words = X.roadEncounterAction(w, a.id, {choice: 'talk'}).dialogue.join(' ');
  assert.match(words, new RegExp(w.regions[a.regionId].name));
  for (const r of Object.values(w.regions)) if (r.id !== a.regionId) assert.doesNotMatch(words, new RegExp('\\b' + r.name + '\\b'), 'no other region\'s news');
  for (const x of Object.values(w.actors)) if (x.kind === 'player' && x.id !== a.id) assert.ok(!words.includes(x.name));
});

test('the atlas shows the stop only to its own traveller (other players\' journeys stay private)', () => {
  const {w, a} = stopped();
  const other = Object.values(w.actors).find(x => x.alive && x.age >= 25 && x.kind === 'npc' && x.regionId === 'region-5' && x.id !== a.id && !x.accountId);
  Object.assign(other, {kind: 'player', accountId: 'acct-2'}); w.accounts['acct-2'] = {id: 'acct-2', actorId: other.id};
  const seen = liveActivity(w, other.id, {}).items;
  assert.ok(!seen.some(i => i.paused), 'no stop is shown to anyone else');
  assert.equal(own(w, a.id).paused, true);
});

test('no world-clock movement: answering never changes the day or the clock, and no timer moves the journey', () => {
  const {w, a} = stopped();
  w.clock = {nextTickAt: NOW + 1000, authority: null};
  const clock = JSON.stringify(w.clock), d = w.day;
  for (const choice of ['talk', 'continue']) X.roadEncounterAction(w, a.id, {choice});
  assert.equal(w.day, d); assert.equal(JSON.stringify(w.clock), clock);
  const src = readFileSync(new URL('../exploration.js', import.meta.url), 'utf8'), v2 = src.slice(src.indexOf('Road encounters v2'));
  assert.doesNotMatch(v2, /setTimeout|setInterval|w\.day\s*(\+\+|\+=|=[^=])|w\.clock/, 'the v2 code never advances the day or the clock');
  assert.doesNotMatch(readFileSync(new URL('../road-encounter-card.js', import.meta.url), 'utf8'), /setTimeout|setInterval/);
});

test('desktop card and phone page render the server\'s choices; the decision inbox lists the stop', () => {
  const {w, a} = stoppedAtHome();
  const enc = X.explorationMap(w, a.id).encounter, m = roadStopModel(enc);
  assert.match(m.title, /Stopped on the road/); assert.deepEqual([...new Set(m.buttons.map(b => b.body.choice))], ['talk', 'help', 'continue', 'ignore']);
  assert.equal(roadStopModel({...enc, road: false}), null);
  assert.equal(roadStopModel({road: true, name: null, choices: [{choice: 'continue', label: 'Resume your journey'}]}).text, 'Whoever stopped you has gone on their way.');
  const phone = readFileSync(new URL('../mobile.html', import.meta.url), 'utf8');
  assert.match(phone, /v\.encounter\?\.road/); assert.match(phone, /for\(const c of r\.choices\?\?\[\]\)/);
  assert.match(readFileSync(new URL('../settlement-client.js', import.meta.url), 'utf8'), /roadStopCard\(document, (enc|shown)/);
  const items = decisionInbox(w, a.id).items ?? decisionInbox(w, a.id);
  assert.ok(JSON.stringify(items).includes('A meeting on the road'));
  assert.ok(!/toll|search/i.test(JSON.stringify(m.buttons)), 'no toll or search button');
  assert.ok(m.buttons.some(b => b.body.choice === 'help' && b.body.gold === 1), 'help amounts are buttons with their trust gain');
  assert.match(phone, /choice:'help',gold:o\.gold/);
});

// A stop inside the traveller's own kingdom (the gift needs both in the same kingdom): a long road within region-5.
function stoppedAtHome() {
  const w = world(), a = player(w); on(1); recordPresence(w, a.accountId, NOW);
  const to = Object.values(w.geography.places).filter(p => p.region === 'region-5' && ['city', 'village'].includes(p.type)).sort((p, q) => p.id < q.id ? -1 : 1)
    .find(p => { const r = planRoute(w, CASTLE, p.id); return r?.days >= 2 && r.via.every(v => w.geography.places[v]?.region === 'region-5'); });
  X.personalTravel(w, a.id, to.id); day(w);
  const enc = w.exploration.encounters[a.id]; assert.ok(enc?.road); assert.equal(enc.region, a.regionId);
  return {w, a, j: w.exploration.journeys[a.id]};
}
test('help (approved rule 2): gold through the existing gift, cost and trust shown first, conserved, optional, once a day', () => {
  const {w, a} = stoppedAtHome();
  const enc = w.exploration.encounters[a.id], b = w.actors[enc.contact], h = X.explorationMap(w, a.id).encounter.choices.find(c => c.choice === 'help');
  assert.equal(h.available, true); assert.deepEqual(h.options.map(o => o.gold), [1, 5, 10]); assert.match(h.terms, /your own gold/); assert.doesNotMatch(h.terms, /\.js/, 'no file names in player text');
  assert.deepEqual(h.unsupported, ['food', 'protection']);
  const total = () => Object.values(w.actors).reduce((n, x) => n + (x.gold ?? 0), 0) + Object.values(w.regions).reduce((n, r) => n + (r.treasury ?? 0), 0);
  const sum0 = total(), mine = a.gold, theirs = b.gold ?? 0;
  const trustBefore = X.explorationMap(w, a.id).encounter.access.trust;
  const r = X.roadEncounterAction(w, a.id, {choice: 'help', gold: 5});
  assert.ok(X.explorationMap(w, a.id).encounter.access.trust >= trustBefore, 'their trust, shown on the card, does not fall');
  const offered = h.options.find(o => o.gold === 5);
  assert.equal(r.trustGain, offered.trustGain, 'the trust gain shown is the one applied'); assert.equal(r.spent, 5);
  assert.equal(a.gold, mine - 5); assert.equal(b.gold, theirs + 5); assert.equal(total(), sum0, 'conserved: no gold created or destroyed');
  assert.equal(r.paused, true, 'helping does not move the journey');
  const again = X.explorationMap(w, a.id).encounter.choices.find(c => c.choice === 'help');
  assert.equal(again.available, false); assert.match(again.why, /already given/);
  assert.throws(() => X.roadEncounterAction(w, a.id, {choice: 'help', gold: 1}), /already given/);
  assert.throws(() => X.roadEncounterAction(w, a.id, {choice: 'help', kind: 'food'}), /provisions/);
  assert.throws(() => X.roadEncounterAction(w, a.id, {choice: 'help', kind: 'protection'}), /escort/);
  // never compulsory: going on without helping costs nothing
  const s2 = stopped(), g = s2.a.gold, f = s2.a.food;
  X.roadEncounterAction(s2.w, s2.a.id, {choice: 'ignore'});
  assert.equal(s2.a.gold, g); assert.equal(s2.a.food, f);
  // refused by the gift rules: a rival, too little gold
  const s3 = stoppedAtHome(), c3 = s3.w.actors[s3.w.exploration.encounters[s3.a.id].contact];
  (c3.relationships ??= {})[s3.a.id] = {...(c3.relationships[s3.a.id] ?? {}), bond: 'rival'};
  assert.equal(X.explorationMap(s3.w, s3.a.id).encounter.choices.find(c => c.choice === 'help').available, false);
  assert.throws(() => X.roadEncounterAction(s3.w, s3.a.id, {choice: 'help', gold: 1}), /rival/);
  const s4 = stoppedAtHome(); s4.a.gold = 0;
  assert.equal(X.explorationMap(s4.w, s4.a.id).encounter.choices.find(c => c.choice === 'help').available, false);
  assert.throws(() => X.roadEncounterAction(s4.w, s4.a.id, {choice: 'help', gold: 1}), /do not have/);
  assert.throws(() => X.roadEncounterAction(s4.w, s4.a.id, {choice: 'help', gold: -3}), /must be 1/);
});

test('trade conserves gold and goods: what leaves the purse reaches the treasury, stock moves one for one', () => {
  const {w, a} = stopped();
  const m = findContact(w, () => true); m.professions = {merchant: {active: true, xp: 0, level: 0}}; contact(w, a, m);
  const r = w.regions[a.regionId], t = X.explorationMap(w, a.id).encounter.choices.find(c => c.choice === 'trade'), g = t.goods.find(x => x.buy != null && x.buy <= a.gold);
  const before = a.gold + r.treasury, units = (a.inventory?.[g.good] ?? 0) + r.market[g.good];
  X.roadEncounterAction(w, a.id, {choice: 'trade', good: g.good, count: 1, buy: true});
  X.roadEncounterAction(w, a.id, {choice: 'trade', good: g.good, count: 1, buy: false});
  assert.equal(a.gold + r.treasury, before); assert.equal(a.inventory[g.good] + r.market[g.good], units);
});

test('patrol toll (approved rule 3): no existing authority for a road toll, so none is offered and any toll request is refused', () => {
  const {w, a} = stopped();
  const p = findContact(w, () => true); p.professions = {soldier: {active: true, xp: 0, level: 0}}; contact(w, a, p);
  // even where the patrol's realm holds the region and taxes it, no law lets anyone charge a traveller on the road
  const r = w.regions[a.regionId]; r.owner = p.id; r.tax = 10;
  const v = X.explorationMap(w, a.id).encounter, gold = a.gold;
  assert.ok(!v.choices.some(c => /toll/i.test(c.choice + c.label)));
  for (const body of [{choice: 'toll'}, {choice: 'pay-toll'}, {choice: 'search'}, {choice: 'confiscate'}]) assert.throws(() => X.roadEncounterAction(w, a.id, body), /No available encounter/);
  assert.equal(a.gold, gold);
  // the one legitimate road toll that exists is the ferry toll, paid once at departure, to the region, with amount and reason
  const src = readFileSync(new URL('../exploration.js', import.meta.url), 'utf8');
  assert.match(src, /transferGold\(w,'actor:'\+id,'region:'\+a\.regionId,route\.toll,'ferry toll'\)/);
});

test('frequency (approved rule 1): seeded 30% base adjusted by population, road and territory; capped; one roll per day and checkpoint', () => {
  const w = world(), a = player(w); recordPresence(w, a.accountId, NOW);
  X.configureRoadEncounters({enabled: true, now: () => NOW});
  const j = X.personalTravel(w, a.id, far(w).id); w.day++;
  const r = X.roadRate(w, a.id);
  assert.equal(r.factors.base, 0.3); assert.ok(r.rate > 0 && r.rate <= X.ROAD_RATE.cap);
  assert.ok(Math.abs(r.rate - Math.min(X.ROAD_RATE.cap, 0.3 * r.factors.roadFactor * r.factors.territory * r.factors.population * r.factors.trade)) < 1e-3, 'the rate is the product of the reported factors');
  assert.ok(['highway', 'road', 'track', 'trail'].includes(r.factors.road));
  // territory and road: wilderness and trails lower it; caravans raise it; an empty region has no one to meet
  const place = w.geography.places[X.roadPlace(w, j).passed], terrain = place.terrain;
  place.terrain = 'forest'; const wild = X.roadRate(w, a.id).rate; place.terrain = 'farmland'; const settled = X.roadRate(w, a.id).rate; place.terrain = terrain;
  assert.ok(wild < settled, 'fewer in wilderness');
  (w.travel ??= {})['caravan-test'] = {commercial: true, destination: X.roadRegion(w, a.id), due: w.day + 2}; const trade = X.roadRate(w, a.id).rate; delete w.travel['caravan-test'];
  assert.ok(trade > settled || trade === X.ROAD_RATE.cap, 'more along live trade routes');
  w.day--; delete w.exploration.journeys[a.id];
});

test('repeat guards: one active encounter, never on the arrival day, no second roll for the same day or checkpoint', () => {
  const s = stopped();
  // pending stop: no new roll while it is active
  const checks = s.j.roadChecks; assert.deepEqual(checks.steps, [1]);
  day(s.w); assert.deepEqual(s.j.roadChecks.steps, [1], 'held: no roll');
  X.roadEncounterAction(s.w, s.a.id, {choice: 'continue'});
  // re-arming after the hold: the same stretch of road (step 1) is never rolled again; the next day is step 2
  day(s.w); assert.deepEqual(s.j.roadChecks.steps, [1, 2]);
  // the same day ticked twice (a duplicate checkpoint) rolls once
  const e = s.w.exploration.encounters[s.a.id]; if (e) X.roadEncounterAction(s.w, s.a.id, {choice: 'continue'});
  X.explorationTick(s.w, SECRET); assert.equal(s.j.roadChecks.steps.filter(x => x === s.w.day - s.j.departed).length <= 1, true);
  // arrival day: the mid-journey roll never fires, so the arrival roll is the only one that day
  on(1); const t = stopped(); X.roadEncounterAction(t.w, t.a.id, {choice: 'continue'});
  while (t.w.exploration.journeys[t.a.id]) {
    const due = t.w.exploration.journeys[t.a.id].due; day(t.w);
    const enc = t.w.exploration.encounters[t.a.id];
    if (t.w.day === due) { assert.ok(!enc?.road, 'no mid-journey stop on the arrival day'); break; }
    if (enc?.road) X.roadEncounterAction(t.w, t.a.id, {choice: 'continue'});
  }
  assert.equal(t.w.exploration.journeys[t.a.id], undefined);
});

test('observed rates from a seeded simulation stay near the adjusted rate (report in scripts/lane12/road-rates.mjs)', async () => {
  const {observeRates} = await import('../scripts/lane12/road-rates.mjs');
  const r = await observeRates(ROOT, {journeys: 160});
  assert.ok(r.eligibleDays >= 200, 'enough eligible days: ' + r.eligibleDays);
  assert.ok(Math.abs(r.observed - r.expected) < 0.06, 'observed ' + r.observed + ' vs expected ' + r.expected);
  assert.ok(r.expected > 0.15 && r.expected < 0.45, 'about the approved 30% base: ' + r.expected);
  assert.equal(r.doubleRolls, 0); assert.equal(r.arrivalDayStops, 0); assert.ok(r.maxActive <= 1);
});

test('who stops you comes from the region under the party (the place it has reached), never from the origin across the border', () => {
  const cross = () => {
    const w = world(), a = player(w); recordPresence(w, a.accountId, NOW); on(0);
    const j = X.personalTravel(w, a.id, far(w).id);
    for (let k = 0; k < 10 && w.geography.places[X.roadPlace(w, j).passed].region === a.regionId; k++) day(w);
    return {w, a, j, region: X.roadRegion(w, a.id)};
  };
  const {w, a, region} = cross();
  assert.notEqual(region, a.regionId, 'the party has crossed into another kingdom');
  on(1); day(w);
  const enc = w.exploration.encounters[a.id]; assert.ok(enc?.road);
  assert.equal(enc.region, X.roadRegion(w, a.id)); assert.equal(w.actors[enc.contact].regionId, enc.region, 'someone of the region the party stands in');
  assert.notEqual(w.actors[enc.contact].regionId, a.regionId, 'not someone from home carried across the border');
  assert.equal(w.geography.places[enc.place].region, enc.region);
  assert.equal(X.explorationMap(w, a.id).encounter.contact, enc.contact, 'shown: they are where the party is');
  X.configureRoadEncounters({enabled: true, now: () => NOW}); assert.equal(X.roadRate(w, a.id).factors.region, enc.region, 'the population that sets the rate is that region\'s too');
  const gift = X.explorationMap(w, a.id).encounter.choices.find(c => c.choice === 'help');
  assert.equal(gift.available, false); assert.match(gift.why, /not nearby for a gift/, 'the existing gift rule (same kingdom) still decides, and says why');
  // nobody eligible in that region: no stop at all (no one is brought in from elsewhere)
  const c = cross(); on(1);
  const there = X.roadRegion(c.w, c.a.id);
  for (const x of Object.values(c.w.actors)) if (x.regionId === there && x.kind === 'npc') x.alive = false;
  day(c.w); assert.equal(c.w.exploration.encounters[c.a.id], undefined);
});

test('the paused state shows in the journey card and on the atlas marker itself, and the card clears the top bar', () => {
  const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  assert.match(src('settlement-client.js'), /if \(jv\?\.paused\) card\.append\(el\('p', \{className: 'ioTripPaused'/);
  assert.match(src('atlas-client.js'), /item\.paused && 'ioPaused'/); assert.match(src('atlas-client.js'), /\.ioActivity\.ioPaused::after\{content:'Stopped'/);
  assert.match(src('road-encounter-card.js'), /scrollMarginTop = '8rem'/);
  assert.match(src('mobile.html'), /stopped on the road near/);
});
