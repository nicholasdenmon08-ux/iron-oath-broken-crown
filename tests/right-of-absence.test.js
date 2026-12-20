// The Right of Absence and the Law of the Displaced Crown (absence.js, docs/right-of-absence.md).
import test from 'node:test'; import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {seedWorld, death, marry, tick, recruit} from '../world.js';
import {addActor} from '../engine.js';
import {migrateWorld, financialSnapshot} from '../alpha-integrity.js';
import {claimBasis, successionAction} from '../succession.js';
import {declareWar} from '../strategy.js';
import {engage, tacticalAction} from '../tactical/encounter.js';
import {aiOrders, aiDeployment} from '../tactical/engine.js';
import {
  absenceConfig, absenceState, recordPresence, presenceOf, characterAbsent, shieldOf, hostileDeath, HOSTILE_CAUSES, HOSTILE_DEATH_PATHS,
  absenceAction, sovereignStage, councilAction, councilOf, absenceTick, requestRefusal, exileAction, absenceView, inactiveDays,
} from '../absence.js';

const SECRET = 'test-secret-123456789';
const H = 3600000, D = 24 * H, T0 = Date.UTC(2027, 0, 1);
const ON = absenceConfig({}, {competitiveRemoval: true}), OFF = absenceConfig({});
const at = (now, cfg = ON) => ({now, cfg});

function actor(w, id, extra = {}) { addActor(w, {id, name: id[0].toUpperCase() + id.slice(1), kind: 'npc', realm: 'Yamamah', regionId: 'region-0', gold: 100, food: 20, soldiers: 0, age: 30, parentIds: [], ...extra}); return w.actors[id]; }
function account(w, id, actorId) { w.accounts[id] = {id, ageBand: 'adult', actorId, blocked: [], membership: 'free'}; }
// A player sovereign with a spouse, an adult heir, a minor child and a council of three sworn vassals.
function realm() {
  const w = seedWorld(); absenceState(w, T0);
  const king = actor(w, 'king', {kind: 'player', gold: 500, items: {'ring-1': {id: 'ring-1', type: 'signet_ring', history: [{owner: 'king', event: 'inherited', day: 1}]}}});
  account(w, 'acct-king', 'king');
  actor(w, 'queen', {spouse: 'king'}); king.spouse = 'queen';
  actor(w, 'prince', {age: 22, parentIds: ['king']});
  actor(w, 'princess', {age: 9, parentIds: ['king']});
  w.fealty ??= {};
  for (const v of ['vassal-a', 'vassal-b', 'vassal-c']) { actor(w, v); w.fealty[v] = {lord: 'king', loyalty: 30, arrears: 0, lastDay: 0, tribute: 2}; }
  w.regions['region-0'].owner = 'king';
  recordPresence(w, 'acct-king', T0);
  return {w, king};
}
const goldTotal = w => financialSnapshot(w).trackedTotal;
const foodTotal = w => Object.values(w.actors).reduce((n, a) => n + (a.food ?? 0), 0) + Object.values(w.regions).reduce((n, r) => n + (r.foodSupply ?? 0), 0);

// ---- Every hostile-death path passes the guard ----------------------------------------------------------------

const SOURCES = ['.', 'tactical'].flatMap(dir => readdirSync(new URL('../' + dir + '/', import.meta.url)).filter(f => f.endsWith('.js')).map(f => (dir === '.' ? '' : dir + '/') + f));
const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('enumeration: only the guard and natural mortality call death(); hostile paths in the registry use hostileDeath', () => {
  const callers = {};
  for (const f of SOURCES) { const n = (src(f).match(/(?<![\w.]|function )death\(w\s*,/g) ?? []).length; if (n) callers[f] = n; }
  // world.js: the natural old-age call in the daily tick; absence.js: the guard.
  assert.deepEqual(callers, {'world.js': 1, 'absence.js': 1}, 'an unguarded death() call was added: route it through hostileDeath() or tag it natural');
  assert.match(src('world.js'), /death\(w,a\.id,\{kind:'natural',cause:'old age'\}\)/);
  for (const p of HOSTILE_DEATH_PATHS) assert.match(src(p.file), new RegExp("hostileDeath\\([^)]*cause: '" + p.cause + "'"), p.file + ' ' + p.cause);
  // Nothing else marks a person dead: the only other alive=false writes are for companion animals.
  for (const f of SOURCES) for (const m of src(f).matchAll(/([\w.?\]\[]+)\.alive\s*=\s*false/g)) assert.ok(f === 'world.js' && m[1] === 'a' || ['formations.js', 'household.js'].includes(f) && m[1] === 'p', f + ': ' + m[0]);
  // Justice and captivity have no death sentence; trials end in pardon, fine, imprisonment or confiscation.
  assert.ok(!/verdict[^;]{0,80}execut/.test(src('succession.js')));
});

test('the guard converts every hostile cause into injury for an absent player and records no private detail', () => {
  for (const cause of HOSTILE_CAUSES) {
    const {w, king} = realm();
    const r = hostileDeath(w, 'king', {cause, by: 'vassal-a'}, at(T0 + 2 * H));
    assert.equal(r.outcome, 'injury', cause); assert.ok(king.alive); assert.ok(king.health < 100);
    const note = w.journal.at(-1);
    assert.equal(note.actor, 'king'); assert.doesNotMatch(note.text, /absen|offline|away|vacation|log|hour|minute/i);
    assert.equal(w.absence.audit.at(-1).outcome, 'injury');
  }
  const {w} = realm();
  assert.throws(() => hostileDeath(w, 'king', {cause: 'misadventure'}), /unknown hostile cause/);
});

test('captivity and defeat fallbacks; captivity needs a real adult captor or becomes injury', () => {
  const {w} = realm();
  assert.equal(hostileDeath(w, 'king', {cause: 'battle', fallback: 'captivity', captor: 'vassal-a'}, at(T0 + H)).outcome, 'captivity');
  assert.equal(w.warLedger.captives.king.captor, 'vassal-a');
  assert.equal(hostileDeath(w, 'queen', {cause: 'battle', fallback: 'captivity', captor: 'princess'}, at(T0 + H)).outcome, 'died', 'an NPC with no protection still dies');
  const x = realm();
  assert.equal(hostileDeath(x.w, 'king', {cause: 'battle', fallback: 'captivity', captor: 'princess'}, at(T0 + H)).outcome, 'injury');
  assert.equal(hostileDeath(x.w, 'king', {cause: 'battle', fallback: 'defeat'}, at(T0 + H)).outcome, 'defeat');
});

test('present players are not shielded; an unplayed character of an active account is; NPC deaths are tagged hostile', () => {
  const {w} = realm();
  assert.equal(shieldOf(w, 'king', at(T0 + 60000)), null, 'active right now');
  assert.ok(shieldOf(w, 'king', at(T0 + 11 * 60000)), 'away from the keyboard');
  w.accounts['acct-king'].characters = ['king', 'prince']; w.accounts['acct-king'].actorId = 'prince';
  assert.ok(characterAbsent(w, 'king', at(T0)), 'not the character being played');
  const n = actor(w, 'npc-9-9');
  assert.equal(hostileDeath(w, 'npc-9-9', {cause: 'duel', by: 'vassal-a'}, at(T0)).outcome, 'died');
  assert.deepEqual([n.alive, n.deathRecord.kind, n.deathRecord.cause, n.deathRecord.by], [false, 'hostile', 'duel', 'vassal-a']);
});

test('an unguarded hostile death is refused by death() itself; natural death still comes to absent players', () => {
  const {w, king} = realm();
  assert.throws(() => death(w, 'king', {kind: 'hostile', cause: 'murder'}), /Right of Absence guard/);
  assert.ok(king.alive);
  death(w, 'king', {kind: 'natural', cause: 'old age'});
  assert.equal(king.alive, false); assert.equal(king.deathRecord.kind, 'natural');
  // And through the dynasty system's own ageing in the daily tick.
  const v = seedWorld(); absenceState(v);
  for (let i = 0; i < 40; i++) { actor(v, 'elder-' + i, {kind: 'player', age: 95}); account(v, 'acct-' + i, 'elder-' + i); }
  v.day = 364; tick(v, SECRET);
  const gone = Object.values(v.actors).filter(a => a.id.startsWith('elder-') && !a.alive);
  assert.ok(gone.length > 0, 'old age still claims absent players');
  assert.ok(gone.every(a => a.deathRecord.kind === 'natural' && a.deathRecord.cause === 'old age'));
});

test('forced marriage: nobody marries an absent player character; autonomous matchmaking leaves players alone', () => {
  const {w} = realm();
  const p = actor(w, 'wanderer', {kind: 'player', age: 25}); account(w, 'acct-w', 'wanderer');
  const n = actor(w, 'suitor', {age: 26});
  assert.throws(() => marry(w, 'wanderer', 'suitor'), /absent player cannot be married/);
  recordPresence(w, 'acct-w', Date.now());
  marry(w, 'wanderer', 'suitor'); assert.equal(p.spouse, 'suitor'); assert.equal(n.spouse, 'wanderer');
  assert.match(src('autonomy.js'), /chooseSpouse\(w,secret,a,free\)/);
});

test('disconnecting mid-battle: the battle still resolves with its consequences; the absent commander lives', () => {
  const w = seedWorld(), a = w.actors['npc-0-0'], b = w.actors['npc-1-0'];
  b.regionId = a.regionId; a.age = 30; b.age = 34; a.gold = 2000; b.gold = 2000;
  recruit(w, a.id, 'sword', 30); recruit(w, a.id, 'levy', 25); recruit(w, b.id, 'spear', 40); recruit(w, b.id, 'levy', 30);
  account(w, 'acct-a', a.id); recordPresence(w, 'acct-a', Date.now());
  declareWar(w, 'region-0', 'region-1');
  const before = a.soldiers + b.soldiers;
  const rec = engage(w, a.id, b.id, 'test-secret-123456');
  tacticalAction(w, a.id, {action: 'deploy', placements: aiDeployment(rec.state, 0)}, 'test-secret-123456');
  w.absence.presence['acct-a'].lastActive = Date.now() - 2 * H; // the player disconnects
  let guard = 0; while (!rec.settled && guard++ < 40) tacticalAction(w, a.id, {action: 'orders', orders: aiOrders(rec.state, 0), turn: rec.state.turn}, 'test-secret-123456');
  assert.ok(rec.settled, 'the engagement was not cancelled'); assert.ok(rec.result);
  assert.ok(a.alive);
  assert.ok(a.soldiers + b.soldiers < before, 'losses stand');
});

// ---- Presence, standing orders, delegation, vacation -----------------------------------------------------------

test('presence is AFK after 10 minutes and absent after an hour by default; thresholds are configurable', () => {
  const {w} = realm();
  assert.equal(presenceOf(w, 'acct-king', at(T0 + 5 * 60000)).state, 'active');
  assert.equal(presenceOf(w, 'acct-king', at(T0 + 15 * 60000)).state, 'afk');
  assert.equal(presenceOf(w, 'acct-king', at(T0 + 2 * H)).state, 'absent');
  const cfg = absenceConfig({ABSENCE_AFK_MINUTES: '2', ABSENCE_REMOVAL_NOTICE_HOURS: '10', ABSENCE_COMPETITIVE_REMOVAL: 'yes'});
  assert.equal(presenceOf(w, 'acct-king', {now: T0 + 3 * 60000, cfg}).state, 'afk');
  assert.equal(cfg.removalNoticeHours, 72, 'notice can be lengthened, never shortened');
  assert.equal(cfg.competitiveRemoval, false, 'only the exact word "on" enables removal');
  assert.equal(absenceConfig({ABSENCE_COMPETITIVE_REMOVAL: 'on'}).competitiveRemoval, true);
  assert.equal(OFF.competitiveRemoval, false, 'off by default');
});

test('standing orders: only your own, from fixed choices; selling surplus conserves gold', () => {
  const {w, king} = realm();
  const o = absenceAction(w, 'acct-king', 'king', {action: 'orders', military: 'defend', economic: 'sellSurplus', household: 'provide'}, at(T0));
  assert.deepEqual([o.military, o.economic, o.household], ['defend', 'sellSurplus', 'provide']);
  assert.throws(() => absenceAction(w, 'acct-king', 'king', {action: 'orders', military: 'invade'}), /invalid military/);
  account(w, 'acct-x', 'queen');
  assert.throws(() => absenceAction(w, 'acct-x', 'king', {action: 'orders', military: 'hold'}), /character unavailable/);
  king.inventory = {wood: 50};
  const g = goldTotal(w);
  absenceTick(w, at(T0 + 3 * H));
  assert.equal(king.inventory.wood, 40, 'sold ten above the reserve'); assert.equal(goldTotal(w), g);
});

test('delegation names a regent through the existing governance appointment', () => {
  const {w} = realm();
  const rec = absenceAction(w, 'acct-king', 'king', {action: 'delegate', delegate: 'vassal-a', scope: 'regent'}, at(T0));
  assert.deepEqual(rec.appointments, ['region-0:regent']);
  assert.equal(w.governance.appointments['region-0:regent'].advisor, 'vassal-a');
  assert.throws(() => absenceAction(w, 'acct-king', 'king', {action: 'delegate', delegate: 'princess'}), /free, living adult/);
  absenceAction(w, 'acct-king', 'king', {action: 'revokeDelegate'}, at(T0));
  assert.equal(w.governance.appointments['region-0:regent'].status, 'revoked');
});

test('vacation: notice window, maximum, cooldown, no dodging engagements, no aggression while away', () => {
  const {w} = realm();
  assert.throws(() => absenceAction(w, 'acct-king', 'king', {action: 'vacation', days: 31}, at(T0)), /1-30 days/);
  w.sieges = {'region-0': {id: 'vassal-b', progress: 0}};
  assert.throws(() => absenceAction(w, 'acct-king', 'king', {action: 'vacation', days: 5}, at(T0)), /siege is under way/);
  delete w.sieges['region-0'];
  const v = absenceAction(w, 'acct-king', 'king', {action: 'vacation', days: 5}, at(T0));
  assert.equal(v.startsAt, T0 + 12 * H);
  assert.equal(requestRefusal(w, 'acct-king', 'king', '/battle', {}, at(T0 + H)), null, 'not yet in effect');
  assert.match(requestRefusal(w, 'acct-king', 'king', '/battle', {}, at(T0 + 13 * H)), /vacation/);
  assert.match(requestRefusal(w, 'acct-king', 'king', '/succession', {action: 'plot'}, at(T0 + 13 * H)), /vacation/);
  assert.equal(requestRefusal(w, 'acct-king', 'king', '/trade', {}, at(T0 + 13 * H)), null);
  assert.throws(() => absenceAction(w, 'acct-king', 'king', {action: 'vacation', days: 2}, at(T0 + 13 * H)), /already declared/);
  absenceAction(w, 'acct-king', 'king', {action: 'endVacation'}, at(T0 + 2 * D));
  assert.throws(() => absenceAction(w, 'acct-king', 'king', {action: 'vacation', days: 2}, at(T0 + 5 * D)), /14 days/);
  absenceAction(w, 'acct-king', 'king', {action: 'vacation', days: 2}, at(T0 + 17 * D));
  // A vacation cancelled during its notice window never took effect, so no cooldown follows it.
  absenceAction(w, 'acct-king', 'king', {action: 'endVacation'}, at(T0 + 17 * D + H));
  absenceAction(w, 'acct-king', 'king', {action: 'vacation', days: 2}, at(T0 + 17 * D + 2 * H));
});

test('vacation pauses the inactivity clock, which resumes from its end', () => {
  const {w} = realm();
  absenceAction(w, 'acct-king', 'king', {action: 'vacation', days: 30}, at(T0));
  assert.equal(sovereignStage(w, 'king', at(T0 + 20 * D)).stage, 'vacation');
  assert.equal(inactiveDays(w, 'acct-king', at(T0 + 20 * D)), 0);
  const end = T0 + 12 * H + 30 * D;
  assert.equal(sovereignStage(w, 'king', at(end + 6 * D)).stage, 'active');
  assert.equal(sovereignStage(w, 'king', at(end + 8 * D)).stage, 'regency');
});

// ---- Sovereign inactivity and lawful removal ---------------------------------------------------------------------

test('inactivity thresholds: 7 days regency, 14 review, 21 removal, all in real time', () => {
  const {w} = realm();
  const stage = days => sovereignStage(w, 'king', at(T0 + days * D)).stage;
  assert.deepEqual([6.9, 7.1, 13.9, 14.1, 20.9, 21.1].map(stage), ['active', 'regency', 'regency', 'review', 'review', 'removal']);
  w.day += 500; assert.equal(stage(1), 'active', 'game days do not count, only real time');
  absenceTick(w, at(T0 + 8 * D));
  assert.ok(w.reports.some(r => /regency/.test(r.text))); assert.equal(w.regions['region-0'].owner, 'king');
  assert.deepEqual(councilOf(w, 'king'), ['vassal-a', 'vassal-b', 'vassal-c']);
});

test('competitive removal stays off unless switched on', () => {
  const {w} = realm();
  assert.throws(() => councilAction(w, 'vassal-a', {action: 'openReview', sovereign: 'king'}, at(T0 + 40 * D, OFF)), /not active/);
  assert.deepEqual(absenceView(w, 'acct-king', 'king', at(T0, OFF)).rules.competitiveRemoval, false);
});

test('a timer alone never transfers a crown', () => {
  const {w} = realm();
  for (let d = 1; d <= 120; d++) absenceTick(w, at(T0 + d * D));
  assert.equal(w.regions['region-0'].owner, 'king', 'four months of absence and no council action');
  const p = councilAction(w, 'vassal-a', {action: 'openReview', sovereign: 'king'}, at(T0 + 121 * D));
  for (let d = 122; d <= 200; d++) absenceTick(w, at(T0 + d * D));
  assert.equal(p.status, 'review'); assert.equal(w.regions['region-0'].owner, 'king', 'an open review is not a removal');
});

test('lawful removal: review, legitimate successor, council majority, 72 hours notice, explicit enactment', () => {
  const {w} = realm(); w.fealty['vassal-c'].loyalty = 60; // will vote against
  assert.throws(() => councilAction(w, 'vassal-a', {action: 'openReview', sovereign: 'king'}, at(T0 + 13 * D)), /not yet available/);
  assert.throws(() => councilAction(w, 'queen', {action: 'openReview', sovereign: 'king'}, at(T0 + 15 * D)), /council/);
  const p = councilAction(w, 'vassal-a', {action: 'openReview', sovereign: 'king'}, at(T0 + 15 * D));
  assert.throws(() => councilAction(w, 'vassal-a', {action: 'proposeRemoval', record: p.id, successor: 'prince'}, at(T0 + 20 * D)), /not yet eligible/);
  assert.throws(() => councilAction(w, 'vassal-a', {action: 'proposeRemoval', record: p.id, successor: 'vassal-b'}, at(T0 + 22 * D)), /lawful claim/);
  councilAction(w, 'vassal-a', {action: 'proposeRemoval', record: p.id, successor: 'prince'}, at(T0 + 22 * D));
  assert.equal(p.status, 'voting');
  councilAction(w, 'vassal-b', {action: 'vote', record: p.id, yes: true}, at(T0 + 22 * D + H));
  assert.equal(p.status, 'voting', 'waits for the whole council or the end of the voting window');
  absenceTick(w, at(T0 + 22 * D + 2 * H)); // the NPC councillor votes by loyalty
  assert.equal(p.status, 'notice');
  const decided = p.decidedAt;
  assert.equal(p.noticeEndsAt - decided, 72 * H);
  assert.ok(w.notices.some(n => n.actor === 'king' && n.kind === 'removal-notice'));
  assert.throws(() => councilAction(w, 'vassal-a', {action: 'enactRemoval', record: p.id}, at(decided + 71 * H)), /notice period/);
  for (let h = 1; h < 72; h++) absenceTick(w, at(decided + h * H));
  assert.equal(w.regions['region-0'].owner, 'king', 'the notice period passing does not by itself transfer anything');
  assert.throws(() => councilAction(w, 'vassal-c', {action: 'enactRemoval', record: p.id}, at(decided + 73 * H)), /voted for removal/);
  councilAction(w, 'vassal-a', {action: 'enactRemoval', record: p.id}, at(decided + 73 * H));
  assert.equal(p.status, 'enacted'); assert.equal(w.regions['region-0'].owner, 'prince');
});

test('the sovereign returning during notice sets the decision aside', () => {
  const {w} = realm();
  const p = councilAction(w, 'vassal-a', {action: 'openReview', sovereign: 'king'}, at(T0 + 22 * D));
  councilAction(w, 'vassal-a', {action: 'proposeRemoval', record: p.id, successor: 'prince'}, at(T0 + 22 * D));
  councilAction(w, 'vassal-b', {action: 'vote', record: p.id, yes: true}, at(T0 + 22 * D));
  councilAction(w, 'vassal-c', {action: 'vote', record: p.id, yes: true}, at(T0 + 22 * D));
  assert.equal(p.status, 'notice');
  recordPresence(w, 'acct-king', T0 + 23 * D);
  assert.equal(p.status, 'withdrawn');
  assert.throws(() => councilAction(w, 'vassal-a', {action: 'enactRemoval', record: p.id}, at(T0 + 30 * D)), /no removal/);
  assert.equal(w.regions['region-0'].owner, 'king');
});

test('a council that votes against keeps the crown where it is', () => {
  const {w} = realm();
  for (const v of ['vassal-b', 'vassal-c']) w.fealty[v].loyalty = 90;
  const p = councilAction(w, 'vassal-a', {action: 'openReview', sovereign: 'king'}, at(T0 + 22 * D));
  councilAction(w, 'vassal-a', {action: 'proposeRemoval', record: p.id, successor: 'prince'}, at(T0 + 22 * D));
  absenceTick(w, at(T0 + 22 * D + H));
  assert.equal(p.status, 'rejected'); assert.equal(w.regions['region-0'].owner, 'king');
});

// ---- The Law of the Displaced Crown ------------------------------------------------------------------------------

function removed() {
  const r = realm(), {w} = r;
  const p = councilAction(w, 'vassal-a', {action: 'openReview', sovereign: 'king'}, at(T0 + 22 * D));
  councilAction(w, 'vassal-a', {action: 'proposeRemoval', record: p.id, successor: 'prince'}, at(T0 + 22 * D));
  councilAction(w, 'vassal-b', {action: 'vote', record: p.id, yes: true}, at(T0 + 22 * D));
  councilAction(w, 'vassal-c', {action: 'vote', record: p.id, yes: true}, at(T0 + 22 * D));
  r.gold = goldTotal(w); r.food = foodTotal(w); r.kingGold = r.king.gold; r.treasury = w.regions['region-0'].treasury;
  r.items = structuredClone(r.king.items);
  councilAction(w, 'vassal-a', {action: 'enactRemoval', record: p.id}, at(p.noticeEndsAt));
  return {...r, p, x: w.absence.exiles.king};
}

test('exile: crown holdings pass, personal wealth and heirlooms stay, gold and food are conserved, provisions are recorded', () => {
  const {w, king, x, gold, food, kingGold, treasury, items} = removed();
  assert.equal(goldTotal(w), gold, 'no gold created or destroyed');
  assert.equal(foodTotal(w), food, 'no food created or destroyed');
  assert.equal(king.gold, kingGold + x.provisions.gold, 'personal purse kept, plus a recorded stipend');
  assert.equal(w.regions['region-0'].treasury, treasury - x.provisions.gold);
  assert.ok(x.provisions.gold > 0 && x.provisions.gold <= 50);
  assert.ok(w.integration.ledger.some(t => t.reason === 'exile provision' && t.to === 'actor:king'));
  assert.deepEqual(king.items, items, 'heirlooms and possessions untouched');
  assert.equal(king.name, 'King'); assert.ok(king.alive);
  assert.deepEqual(x.household.sort(), ['king', 'princess', 'queen']);
  assert.ok(!x.household.includes('prince'), 'the successor is not exiled');
  assert.equal(w.fealty['vassal-a'].lord, 'prince', 'local vassals follow the crown');
  const d = w.displacedDynasties.find(d => d.former === 'king');
  assert.ok(d.lawful && !d.restored);
  assert.notEqual(x.haven, 'region-0'); assert.equal(w.travel.king.destination, x.haven);
  assert.ok(w.notices.some(n => n.actor === 'king' && n.kind === 'displaced-crown'));
});

test('exile protection: household spared from hostile death; independent adults keep agency; minors protected and unnamed', () => {
  const {w, x} = removed();
  const adult = actor(w, 'elder-son', {age: 30, parentIds: ['king']});
  assert.ok(!x.household.includes('elder-son'));
  assert.equal(hostileDeath(w, 'queen', {cause: 'assassination'}, at(T0 + 40 * D)).outcome, 'injury');
  assert.equal(hostileDeath(w, 'princess', {cause: 'execution'}, at(T0 + 40 * D)).outcome, 'injury');
  recordPresence(w, 'acct-king', T0 + 40 * D);
  assert.ok(shieldOf(w, 'princess', at(T0 + 40 * D)), 'a minor in exile stays protected even when the parent is present');
  assert.ok(!w.reports.some(r => /Princess/.test(r.text)), 'public reports never name the children');
  assert.equal(absenceView(w, 'acct-x', 'princess', at(T0 + 40 * D)).council.length, 0);
  assert.throws(() => councilAction(w, 'princess', {action: 'openReview', sovereign: 'prince'}, at(T0 + 40 * D)), /adult/);
  assert.ok(claimBasis(w, 'elder-son', w.regions['region-0']), 'legitimate dynastic claims survive');
  assert.ok(adult.alive);
});

test('grace period, then restoration and the other return paths', () => {
  const {w, x} = removed();
  assert.match(requestRefusal(w, 'acct-king', 'king', '/succession', {action: 'claim', region: 'region-0'}, at(T0 + 30 * D)), /grace/);
  assert.match(requestRefusal(w, 'acct-king', 'king', '/battle', {}, at(T0 + 30 * D)), /grace/);
  w.day = x.graceUntilDay;
  assert.equal(requestRefusal(w, 'acct-king', 'king', '/battle', {}, at(T0 + 30 * D)), null, 'restoration gameplay is paused, not removed');
  const v = absenceView(w, 'acct-king', 'king', at(T0 + 30 * D));
  assert.deepEqual(v.exile.returnPaths.map(p => p.path), ['negotiated return', 'foreign patronage', 'found a new household', 'peaceful settlement of claims', 'restoration movement', 'commercial or political reinvention']);
  exileAction(w, 'king', {action: 'petitionReturn'}, at(T0 + 30 * D));
  assert.equal(absenceView(w, 'acct-p', 'prince', at(T0 + 30 * D)).pendingAnswers[0].kind, 'return');
  exileAction(w, 'prince', {action: 'answer', former: 'king', accept: true}, at(T0 + 30 * D));
  assert.equal(x.status, 'returned');
});

test('a peaceful settlement moves the successor\'s own gold and retires the former ruler\'s personal claim', () => {
  const {w, king} = removed();
  w.actors.prince.gold = 300;
  const g = goldTotal(w), kingGold = king.gold;
  exileAction(w, 'king', {action: 'offerSettlement', gold: 120}, at(T0 + 30 * D));
  exileAction(w, 'prince', {action: 'answer', former: 'king', accept: true}, at(T0 + 30 * D));
  assert.equal(goldTotal(w), g); assert.equal(king.gold, kingGold + 120); assert.equal(w.actors.prince.gold, 180);
  king.regionId = 'region-0'; w.day += 1000;
  assert.throws(() => successionAction(w, 'king', {action: 'claim', region: 'region-0'}), /renounced/);
});

// ---- Persistence ------------------------------------------------------------------------------------------------

test('save round-trip and idempotent migration preserve accounts, characters, possessions and the new state', () => {
  const {w} = removed(); migrateWorld(w);
  const saved = JSON.parse(JSON.stringify(w));
  const loaded = migrateWorld(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(loaded, saved);
  assert.deepEqual(migrateWorld(structuredClone(loaded)), loaded, 'idempotent');
  const legacy = seedWorld(); account(legacy, 'acct-old', 'npc-0-0');
  const before = JSON.parse(JSON.stringify(legacy)); delete before.absence;
  const old = JSON.parse(JSON.stringify(before));
  migrateWorld(old);
  assert.deepEqual(old, {...before, schemaVersion: 1}, 'an old save loads exactly as it was');
  absenceState(old); // first use after loading
  assert.ok(old.absence && Number.isFinite(old.absence.since));
  assert.deepEqual(old.accounts, before.accounts); assert.deepEqual(old.actors, before.actors); assert.deepEqual(old.regions, before.regions);
  const damaged = migrateWorld({...structuredClone(saved), absence: {since: 5, presence: [], audit: 'x'}});
  assert.deepEqual([damaged.absence.since, damaged.absence.presence, damaged.absence.audit], [5, {}, []], 'malformed parts repaired, history kept');
  // An old save is never judged inactive from before the system existed.
  assert.equal(sovereignStage({...old, regions: {...old.regions, 'region-0': {...old.regions['region-0'], owner: 'npc-0-0'}}}, 'npc-0-0', at(old.absence.since + D)).stage, 'active');
});
