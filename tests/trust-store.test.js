// A first friendly act must never read as distrust, and the older signed score keeps its own scale for the rules that use it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {patronage} from '../patronage.js';
import {issue, decide, abandon} from '../engine.js';
import {catalog} from '../catalog.js';
import {socialTrust} from '../social-memory.js';
import {trustIn} from '../conversation-access.js';
import {adjustTrust} from '../society-common.js';
import {startTrust} from '../trust-store.js';

const pair = () => { const w = seedWorld(600), [a, b] = Object.values(w.actors).filter(x => x.kind === 'npc' && x.age >= 25 && x.regionId === 'region-1'); w.fealty ??= {}; w.fealty[b.id] = {lord: a.id, loyalty: 50}; for (const x of [a, b]) { x.trust = {}; delete x.relationships; delete x.travelContacts; } return {w, a, b}; };
test('unset trust is neutral, and a visit raises it', () => {
  const {w, a, b} = pair(); assert.equal(socialTrust(b, a.id), 50); patronage(w, a.id, b.id, 'visit'); assert.equal(b.trust[a.id], 4, 'the signed score is unchanged for the rules that read it'); assert.equal(socialTrust(b, a.id), 54); assert.equal(trustIn(b, a.id), 54);
  w.day++; patronage(w, a.id, b.id, 'visit'); assert.equal(socialTrust(b, a.id), 58);
});
test('a known regard is kept, not halved', () => { const {w, a, b} = pair(); b.relationships = {[a.id]: {trust: 70}}; patronage(w, a.id, b.id, 'visit'); assert.equal(socialTrust(b, a.id), 72); });
test('finishing or failing a mission moves regard up or down from neutral', () => {
  const {w, a} = pair(), t = catalog.find(x => x.category === 'exploration' && !x.authority && !x.institution && !x.professionRequired && !x.faithRequired), king = w.regions['region-1'].owner; w.actors[king].gold += 9000; Object.assign(a, {gold: 500, food: 500});
  issue(w, {id: 'q', templateId: t.id, regionId: 'region-1', issuerId: king, obligation: 'oath'}); decide(w, {missionId: 'q', actorId: a.id, decision: 'accept', approach: t.approaches[0]}); abandon(w, 'q', a.id); assert.equal(a.trust[king], -15); assert.equal(socialTrust(a, king), 35);
});
test('a later change on the shared scale replaces the old starting point, and a save keeps it', () => {
  const {w, a, b} = pair(); patronage(w, a.id, b.id, 'visit'); const c = JSON.parse(JSON.stringify(b)); assert.equal(socialTrust(c, a.id), 54); adjustTrust(w, b.id, a.id, 3); assert.equal(socialTrust(b, a.id), 57); assert.equal(b.trustBase[a.id], undefined); assert.equal(startTrust(b, a.id), 57);
});
test('canon ties on the shared scale read as before', () => { const w = seedWorld(600); assert.equal(socialTrust(w.actors.mccray, 'zen-mccray'), 85); });
