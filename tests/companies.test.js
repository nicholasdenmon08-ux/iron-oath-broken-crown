// Companies: named by a victory, steadied by what they have been through, diluted by recruits, never replaced once destroyed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld, recruit} from '../world.js';
import {declareWar} from '../strategy.js';
import {engage, tacticalAction, tacticalOverview} from '../tactical/encounter.js';
import {aiDeployment, aiOrders, createBattle, deploy, resolveTurn, tacticalView} from '../tactical/engine.js';
import {companyOf, companyFought, companiesView, rejoin} from '../companies.js';
const secret = 'companies-secret-123456', fight = (o = {}) => ({battle: 'b1', title: 'Battle of Ford', placeName: 'Ford', initial: 40, survivors: 40, result: 'victory', ...o});

test('a company is named by its first victory, grows with battles, and recruits dilute it', () => {
  const w = {day: 5}, a = {army: {spear: 40}}; companyFought(w, a, 'spear', fight({result: 'defeat', battle: 'b0'})); assert.equal(a.companies.spear.name, null); companyFought(w, a, 'spear', fight()); assert.equal(a.companies.spear.name, 'The Ford Spears');
  const c = companyOf(a, 'spear').cohesion; companyFought(w, a, 'spear', fight()); assert.equal(companyOf(a, 'spear').cohesion, c, 'a battle counts once'); a.army.spear = 80; assert.equal(companyOf(a, 'spear').cohesion, Math.round(c / 2)); assert.equal(companyFought(w, a, 'levy', fight({initial: 5})), null);
  companyFought(w, a, 'spear', fight({battle: 'b2', survivors: 0, result: 'defeat'})); assert.equal(companyOf(a, 'spear'), null); const v = companiesView(a); assert.equal(v.fallen[0].name, 'The Ford Spears'); companyFought(w, a, 'spear', fight({battle: 'b3', placeName: 'Hill'})); assert.equal(a.companies.spear.name, 'The Hill Spears'); assert.equal(a.companies.spear.fought, 1);
});

test('a proven company is shaken less by the same losses, and an enemy cannot read its cohesion', () => {
  const run = company => { const u = (id, type) => ({id, name: id, type, count: 60}); let s = createBattle({seed: 'co', sides: [[u('a', 'infantry')], [{...u('b', 'infantry'), company}]]}); s = deploy(s, 0, aiDeployment(s, 0)); s = deploy(s, 1, aiDeployment(s, 1)); s.terrain = s.terrain.map(() => 'plain'); Object.assign(s.units[0], {x: 7, y: 5}); Object.assign(s.units[1], {x: 8, y: 5}); return resolveTurn(s, 1, [{unit: 'a', kind: 'attack', target: 'b'}], []); };
  const raw = run(null), old = run({name: 'The Ford Spears', cohesion: 100}); assert.equal(raw.units[1].count, old.units[1].count); assert.ok(old.units[1].morale > raw.units[1].morale);
  const seen = tacticalView(old, 0).units.find(u => u.id === 'b'); assert.equal(seen.company, 'The Ford Spears'); assert.equal(seen.cohesion, undefined); assert.equal(tacticalView(old, 1).units.find(u => u.id === 'b').cohesion, 100);
});

test('a real battle is remembered by the men who fought it, and never counts more veterans than there are men', () => {
  const w = seedWorld(), a = w.actors['npc-0-0'], b = w.actors['npc-1-0']; b.regionId = a.regionId; a.age = b.age = 30; a.gold = b.gold = 4000; recruit(w, a.id, 'sword', 60); recruit(w, b.id, 'spear', 30); declareWar(w, 'region-0', 'region-1');
  const rec = engage(w, a.id, b.id, secret); tacticalAction(w, a.id, {action: 'deploy', placements: aiDeployment(rec.state, 0)}, secret); let n = 0; while (!rec.settled && n++ < 40) tacticalAction(w, a.id, {action: 'orders', orders: aiOrders(rec.state, 0), turn: rec.state.turn}, secret);
  assert.ok(rec.settled); for (const x of [a, b]) for (const [k, c] of Object.entries(x.companies ?? {})) { assert.equal(c.honours.length, 1); assert.ok(c.men <= x.army[k]); } const v = tacticalOverview(w, a.id).companies.standing[0]; assert.equal(v.honours[0].title, rec.result.title); assert.equal(v.men, a.soldiers); assert.ok(!JSON.stringify(v).includes('undefined'));
});

test('veterans ransomed or released rejoin their company as veterans; recruits and destroyed companies are unaffected', () => {
  const a = {army: {spear: 40}, soldiers: 40};
  companyFought({day: 3}, a, 'spear', fight({survivors: 40})); const steady = companyOf(a, 'spear').cohesion;
  a.army.spear = 25; a.soldiers = 25; a.companies.spear.men = 25; // fifteen were taken
  rejoin(a, {spear: 15, archer: 5});
  assert.equal(a.soldiers, 45); assert.equal(a.companies.spear.men, 40); assert.equal(companyOf(a, 'spear').cohesion, steady); assert.equal(a.companies.archer, undefined);
});
