// The library's capped influences wired into the real systems (agriculture, governance, diplomacy, command).
import test from 'node:test';
import assert from 'node:assert/strict';
import {economicTick} from '../economy.js';
import {applyLawRelief, seedWorld, recruit} from '../world.js';
import {diplomaticChoice} from '../intrigue.js';
import {declareWar} from '../strategy.js';
import {engage} from '../tactical/encounter.js';
import {INFLUENCE_CAPS} from '../knowledge-influence.js';

const region = () => ({id: 'r', population: 10000, weather: {harvest: 100}, market: {food: 0}, demography: {children: 0, adults: 6000, elders: 0, programs: {}, lastDay: -1}});
const foodMade = (levels) => { const w = {day: 1, actors: {}, regions: {r: region()}, knowledge: {regionLevels: {r: levels}}}; economicTick(w); return w.regions.r.market.food + Math.ceil(10000 / 90); };

test('agriculture: the region\'s best agriculture work raises market food production by at most 4%', () => {
  const base = foodMade({}), learned = foodMade({agriculture: 100}), absurd = foodMade({agriculture: 1e9});
  assert.ok(learned > base, `${learned} > ${base}`);
  assert.ok(learned <= Math.floor(base * (1 + INFLUENCE_CAPS.agriculture)) + 1, 'cap ×1.04');
  assert.equal(absurd, learned, 'levels are clamped: more cannot stack past the cap');
});

test('governance: law knowledge relieves at most half a point of unrest a week, fractions carried', () => {
  const w = {knowledge: {learning: {king: {fields: {law: 100}}}, regionLevels: {r: {law: 100}}}};
  const r = {id: 'r', owner: 'king', unrest: 50};
  let relieved = 0; for (let week = 0; week < 10; week++) relieved += applyLawRelief(w, r);
  assert.equal(relieved, 5); assert.equal(r.unrest, 45);
  const none = {id: 'r', owner: 'nobody', unrest: 50}; applyLawRelief({}, none); assert.equal(none.unrest, 50);
  const calm = {id: 'r', owner: 'king', unrest: 0}; applyLawRelief(w, calm); assert.equal(calm.unrest, 0); assert.equal(calm.lawRelief, undefined);
});

test('diplomacy: a learned envoy adds at most 5 acceptance points to an alliance proposal', () => {
  const mk = (law) => ({day: 1, treaties: {}, regions: {a: {id: 'a', owner: 'x'}, b: {id: 'b', owner: 'y'}},
    actors: {x: {id: 'x', alive: true, age: 40, trust: {}}, y: {id: 'y', alive: true, age: 40, trust: {x: 41}}},
    knowledge: {learning: {x: {fields: {law}}}}});
  const offer = {type: 'alliance', from: 'x', to: 'y'};
  assert.equal(diplomaticChoice(mk(0), offer), false, 'trust 41 is short of 45');
  assert.equal(diplomaticChoice(mk(100), offer), true, '41 + 5 clears it');
  const far = mk(100); far.actors.y.trust.x = 39; assert.equal(diplomaticChoice(far, offer), false, 'the bonus is capped at 5');
});

test('command: a commander learned in military science starts their own formation up to 3 morale higher', () => {
  const battle = (level) => {
    const w = seedWorld(), a = w.actors['npc-0-0'], b = w.actors['npc-1-0'];
    b.regionId = a.regionId; a.age = 30; b.age = 34; a.gold = 2000; b.gold = 2000; a.morale = 70;
    recruit(w, a.id, 'sword', 30); recruit(w, b.id, 'spear', 30); declareWar(w, 'region-0', 'region-1');
    w.knowledge = {...(w.knowledge ?? {}), learning: {[a.id]: {fields: {'military-science': level}}}};
    const rec = engage(w, a.id, b.id, 'test-secret-123456'), own = rec.state.units.find(u => u.commander && u.owner === a.id);
    return own.morale;
  };
  const plain = battle(0), learned = battle(100);
  assert.equal(learned - plain, INFLUENCE_CAPS.military);
});
