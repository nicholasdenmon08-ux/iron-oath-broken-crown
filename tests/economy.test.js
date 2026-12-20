import test from 'node:test';import assert from 'node:assert/strict';import {economicAction as act,economicTick as tick,economy,marketPrice} from '../economy.js';
const fixture=()=>({day:1,actors:{a:{id:'a',alive:true,age:30,gold:100},b:{id:'b',alive:true,age:30,gold:100}},regions:{r:{owner:'a',population:100,market:{food:100}}},geography:{places:{p:{x:1,y:1,region:'r'}}},estates:{serial:1,records:{'1':{id:'1',owner:'a',place:'p',shares:100}}}});
test('rent consent, arrears and conservation',()=>{const w=fixture();act(w,'a',{action:'lease',property:'1',other:'b',rent:20});assert.throws(()=>act(w,'a',{action:'rentAccept',lease:'1'}));act(w,'b',{action:'rentAccept',lease:'1'});assert.throws(()=>act(w,'b',{action:'rentAccept',lease:'1'}));w.day=8;tick(w);tick(w);assert.equal(w.actors.a.gold,140);assert.equal(w.actors.a.gold+w.actors.b.gold,200);w.day=15;w.actors.b.gold=0;tick(w);assert.equal(economy(w).leases['1'].arrears,20);});
test('parcel shares and boundaries conserved',()=>{const w=fixture();act(w,'a',{action:'parcel',property:'1',other:'b',shares:25});const [a,b]=Object.values(w.estates.records);assert.equal(a.shares+b.shares,100);assert.ok(Math.abs(a.bounds.x+a.bounds.width-b.bounds.x)<1e-9);assert.ok(Math.abs(a.bounds.width+b.bounds.width-.2)<1e-9);});
test('market scarcity increases prices and spread prevents instant profit',()=>{assert.ok(marketPrice({market:{food:10}},'food')>marketPrice({market:{food:1000}},'food'));assert.ok(marketPrice({market:{food:100}},'food',true)>marketPrice({market:{food:100}},'food',false));});
test('NPC guild members elect the most experienced practitioner; player votes stand', async () => {
  const {economicTick} = await import('../economy.js');
  const m = (id, xp, kind = 'npc') => ({id, kind, alive: true, age: 30, professions: {artisan: {active: true, xp}}});
  const w = {day: 60, regions: {}, actors: {a: m('a', 10), b: m('b', 90), c: m('c', 40), p: m('p', 5, 'player')},
    advancement: {guilds: {'r:artisan': {region: 'r', profession: 'artisan', members: {a: {}, b: {}, c: {}, p: {}}, treasury: 0, leader: null}}},
    economy: {leases: {}, claims: {}, votes: {'r:artisan:1': {p: 'c'}}, rivals: {}, history: [], serial: 0, lastDay: -1}};
  const v = w.economy.votes['r:artisan:1'];
  economicTick(w);
  const g = w.advancement.guilds['r:artisan'];
  assert.equal(w.economy.votes['r:artisan:1'], undefined, 'counted ballots are cleared (no save growth)');
  assert.equal(v.p, 'c', 'the player vote is untouched'); assert.equal(v.a, 'b'); assert.equal(v.c, 'b'); assert.equal(v.b, 'c', 'the best votes for the next best');
  assert.equal(g.leader, 'b');
});
