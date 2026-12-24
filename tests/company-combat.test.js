import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCompany, companyOrders, companyRound, COMPANY_ORDERS} from '../tactical/company-combat.js';
import {createPartyEncounter, resolveCombatRound} from '../tactical/party-combat.js';
import {appearanceOf} from '../appearance.js';
import {fixture, fixtureWorld, runCompany, PLANS} from '../scripts/company-fixture.mjs';

const ids = k => Array.from({length: 10}, (_, i) => k + '-' + (i + 1)), company = (w, seed = 's') => createCompany(w, {id: 'c', sideA: ids('north'), sideB: ids('south'), seed});

test('ten a side is allowed for a company only; the smaller fights keep their limits', () => {
  const w = fixtureWorld(); assert.equal(company(w).fighters.length, 20); const o = {sideA: ids('north'), sideB: ids('south')};
  assert.throws(() => createPartyEncounter(w, {...o, mode: 'party'}), /Max 5/); assert.throws(() => createPartyEncounter(w, {...o, mode: 'duel'}), /Max 1/);
  w.actors['north-11'] = {...w.actors['north-1'], id: 'north-11'}; assert.throws(() => createCompany(w, {sideA: [...ids('north'), 'north-11'], sideB: ids('south')}), /Max 10/);
  w.actors['north-2'].age = 17; assert.throws(() => company(w), /adult/);
});
test('two players on opposite sides must both agree', () => {
  const w = fixtureWorld(); w.actors['north-1'].kind = w.actors['south-1'].kind = 'player'; const o = {sideA: ids('north'), sideB: ids('south')};
  assert.throws(() => createCompany(w, {...o, consent: {'north-1': true}}), /consent/); assert.ok(createCompany(w, {...o, consent: {'north-1': true, 'south-1': true}}));
});
test('replaying the recorded blows gives exactly the recorded condition, every round', () => {
  for (const seed of ['a', 'b', 'c', 'd']) for (const plan of Object.values(PLANS)) {
    const {start, rounds, enc} = runCompany(seed, plan, PLANS.free), hp = Object.fromEntries(start.map(f => [f.id, f.hp])), status = Object.fromEntries(start.map(f => [f.id, f.status]));
    for (const r of rounds) {
      for (const a of r.acts) { if (a.struck) { hp[a.struck] = Math.max(0, hp[a.struck] - a.damage); assert.equal(a.hp, hp[a.struck]); status[a.struck] = a.status; } if (a.result === 'yielded') status[a.by] = 'surrendered'; if (a.result === 'withdrew') status[a.by] = 'retreated'; }
      for (const f of r.after) assert.deepEqual([f.id, f.hp, f.status], [f.id, hp[f.id], status[f.id]], seed + ' round ' + r.round);
    }
    assert.equal(enc.status, 'resolved'); assert.ok(enc.round <= 20);
  }
});
test('every order works; a focus needs a foe still fighting; the leader may act alone', () => {
  const w = fixtureWorld(), e = company(w); for (const order of Object.keys(COMPANY_ORDERS)) companyOrders(e, 0, {order, target: 'south-1'});
  assert.throws(() => companyOrders(e, 0, {order: 'constructor'}), /Unknown order/); assert.throws(() => companyOrders(e, 0, {order: 'focus', target: 'north-2'}), /still fighting/);
  const o = companyOrders(e, 0, {order: 'press', leader: {action: 'parry'}}); assert.equal(o['north-1'].action, 'parry'); assert.equal(o['north-2'].action, 'heavy');
  companyRound(w, e, {order: 'withdraw'}, {order: 'hold'}); assert.equal(e.status, 'resolved'); assert.equal(e.winnerSide, 1); assert.ok(e.fighters.filter(f => f.side === 0).every(f => f.status === 'retreated'));
});
test('the smaller fights are written down as before, without the extra record', () => {
  const w = fixtureWorld(), e = createPartyEncounter(w, {mode: 'party', sideA: ids('north').slice(0, 3), sideB: ids('south').slice(0, 3), seed: 'x'}); resolveCombatRound(w, e); assert.deepEqual(Object.keys(e.log[0]).sort(), ['events', 'round']);
});
test('the sample file is what the rules give today', () => {
  assert.deepEqual(JSON.parse(readFileSync(new URL('./fixtures/company-10v10.json', import.meta.url))), JSON.parse(JSON.stringify(fixture())), 'run: node scripts/company-fixture.mjs --out tests/fixtures/company-10v10.json');
});
test('an unknown kind of fight is refused, and nothing a player can reach starts a company', () => {
  const w = fixtureWorld(); for (const mode of ['skirmish', 'constructor', '', null]) assert.throws(() => createPartyEncounter(w, {mode, sideA: ['north-1'], sideB: ['south-1']}), /Unknown kind/);
  for (const f of ['server.js', 'personal-combat.js', 'player-bout.js', 'player-party.js', 'world.js']) assert.doesNotMatch(readFileSync(new URL('../' + f, import.meta.url), 'utf8'), /company-combat|createCompany|mode: *'company'/, f);
});
test('the file is the same every time, and each look is the one the game shows', () => {
  assert.equal(JSON.stringify(fixture('z')), JSON.stringify(fixture('z'))); const w = fixtureWorld(), d = fixture(); assert.equal(d.replayVersion, 1); assert.equal(d.kind, 'skirmish');
  for (const f of d.fighters) { const a = appearanceOf(w, f.id); assert.deepEqual(Object.keys(f.look.worn), Object.keys(a.worn)); for (const [slot, x] of Object.entries(f.look.worn)) for (const k of ['type', 'part', 'mat', 'heraldic']) assert.equal(x[k], a.worn[slot][k]); assert.deepEqual(f.look.heraldry, a.heraldry); assert.match(f.look.heraldry.colours.field, /^#/); }
  assert.notEqual(d.fighters[0].look.heraldry.colours.field, d.fighters[10].look.heraldry.colours.field);
});
