// LIVING-NARRATIVE-75 vertical slice & contract verification:
// 1. Actual economic shortage (foodSupply < foodDemand -> integrationTick food-shortage) generates
//    an idempotent causal arc + real funded engine.js mission with provenance and stable IDs.
// 2. Player accepts & resolves via existing engine.js decide() + advance() -> economy, relationships,
//    and world chronicle reflect the result, and later NPC stories (tavern-midnight & location-encounters)
//    cite the resolved event as verified 'fact' ('World Chronicle').
// 3. Player decline -> competing autonomous NPC resolves the same mission via existing npcDecisions() +
//    advance() -> syncNarrativeOutcomes records resolverKind === 'npc' and later stories reference it.
// 4. Missing shipment expiration branch -> escrow refunded (zero gold leak), unrest rises, escalation
//    branch recorded, chronicle updated.
// 5. Privacy, anti-farming, deterministic zero-AI templates & optional proseHook leakage guard.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeStrategy} from '../strategy.js';
import {initializeGeography} from '../geography.js';
import {integrationTick, emit} from '../integration.js';
import {decide, advance, npcDecisions} from '../engine.js';
import {explorationMap} from '../exploration.js';
import {settlementView, residenceOf} from '../settlement-view.js';
import {buildMidnightStory} from '../tavern-midnight.js';
import {locationEncounterView} from '../location-encounters.js';
import {scanNarrativeTriggers, syncNarrativeOutcomes, narrativeStoriesFor, narrativeView, renderNarrativeTemplate} from '../living-narrative.js';

const SECRET = 'living-narrative-75-secret-0123456789';

function setupWestmark() {
  const w = initializeStrategy(seedWorld(600));
  initializeGeography(w);
  const regionId = 'region-5';
  const r = w.regions[regionId];
  const place = Object.values(w.geography.places).find(p => p.region === regionId && p.type === 'fortress')
    ?? Object.values(w.geography.places).find(p => p.region === regionId && ['city', 'village'].includes(p.type));
  const player = w.actors.delmont;
  player.kind = 'player'; player.gold = 400; player.food = 150; player.skill = 95; player.soldiers = 60;
  explorationMap(w, player.id);
  w.exploration.locations[player.id] = place.id;
  return {w, r, regionId, place, player};
}

test('vertical slice: real food shortage -> NPC request -> player resolves via engine.js -> economy, trust, chronicle & later NPC story', () => {
  const {w, r, regionId, place, player} = setupWestmark();
  // Trigger an ACTUAL economic food shortage and let existing integrationTick emit 'food-shortage'
  r.foodSupply = 400; r.foodDemand = 1000; r.market.food = 300;
  integrationTick(w);
  assert.ok(w.integration.events.some(e => e.type === 'food-shortage' && e.region === regionId));

  // Scan triggers -> generates 1 causal arc + real funded engine.js mission (idempotent on re-scan!)
  const first = scanNarrativeTriggers(w, {regionId});
  assert.equal(first.length, 1);
  const arc = first[0];
  assert.equal(arc.kind, 'food-shortage');
  assert.equal(arc.provenance.verified, true);
  assert.equal(arc.provenance.causeType, 'food-shortage');
  assert.ok(w.missions[arc.missionId], 'real engine.js mission issued');
  assert.ok(w.missions[arc.missionId].escrow > 0, 'mission reward escrowed');
  assert.equal(scanNarrativeTriggers(w, {regionId}).length, 0, 'idempotent: no repeat farming/duplication');

  // While open, local NPC story is clearly attributed 'rumor' (not verified fact yet)
  const patron = Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.regionId === regionId && a.age >= 18 && a.id !== arc.issuerId);
  const openStory = buildMidnightStory(w, player.id, place, {id: patron.id, name: patron.name});
  assert.equal(openStory.attribution, 'rumor');
  assert.equal(openStory.verified, false);
  assert.match(openStory.sourceLabel, /Attributed Rumor/);

  // Player accepts and resolves through EXISTING engine.js decide() + advance()
  const m = w.missions[arc.missionId];
  const foodBefore = r.foodSupply, marketBefore = r.market.food, unrestBefore = r.unrest;
  decide(w, {missionId: m.id, actorId: player.id, decision: 'accept', approach: m.approaches[0], soldiers: 0, secret: SECRET});
  syncNarrativeOutcomes(w);
  assert.equal(arc.status, 'active');
  assert.equal(arc.resolverKind, 'player');

  while (w.day < m.assignment.due) advance(w, w.day + 1, SECRET);
  const settled = syncNarrativeOutcomes(w);
  assert.equal(settled.length, 1);
  assert.ok(['resolved', 'failed'].includes(arc.status));
  assert.ok(arc.chronicleId, 'world chronicle entry created');
  assert.ok(w.chronicles.events.some(e => e.arcId === arc.id), 'recorded in w.chronicles.events');

  if (arc.status === 'resolved') {
    assert.ok(r.foodSupply > foodBefore, 'economy foodSupply improved');
    assert.ok(r.market.food > marketBefore, 'market food improved');
    assert.ok(r.unrest <= unrestBefore, 'regional unrest eased');
    assert.ok(player.travelContacts?.[arc.issuerId]?.meetings >= 1, 'relationship recorded');
  }

  // Later NPC stories in BOTH tavern-midnight and location-encounters reference the outcome as verified 'fact'
  const laterTavernStory = buildMidnightStory(w, player.id, place, {id: patron.id, name: patron.name});
  assert.equal(laterTavernStory.attribution, 'fact');
  assert.equal(laterTavernStory.verified, true);
  assert.match(laterTavernStory.sourceLabel, /World Chronicle/);
  assert.equal(laterTavernStory.arcId, arc.id);

  const settleView = settlementView(w, player.id, place.id, {hour: 12});
  const locContract = locationEncounterView(w, player.id, place, {
    kind: 'keep', buildingId: 'civic:keep', buildingName: 'Castle Delmont Keep',
    people: settleView.people, occupants: [], hour: 12, residence: residenceOf,
  });
  assert.equal(locContract.story.attribution, 'fact');
  assert.equal(locContract.story.arcId, arc.id);
});

test('competing NPC resolution: player declines -> autonomous NPC resolves via npcDecisions() -> chronicle & stories cite NPC', () => {
  const {w, r, regionId, player} = setupWestmark();
  emit(w, 'missing-shipment', {region: regionId, commodity: 'grain'});
  const [arc] = scanNarrativeTriggers(w, {regionId});
  assert.ok(arc && arc.kind === 'missing-shipment');

  // Player declines through existing engine.js decide()
  decide(w, {missionId: arc.missionId, actorId: player.id, decision: 'decline', secret: SECRET});
  assert.equal(w.missions[arc.missionId].status, 'available', 'mission stays open for competing NPCs');

  // Ensure a motivated wealthy NPC can compete via existing npcDecisions()
  const rival = Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.regionId === regionId && a.age >= 20 && a.id !== arc.issuerId);
  rival.gold = 300; rival.food = 100; rival.ambition = 'wealth'; rival.skill = 90;
  npcDecisions(w, SECRET);
  assert.equal(w.missions[arc.missionId].status, 'active', 'competing NPC accepted the open mission');
  const due = w.missions[arc.missionId].assignment.due;
  while (w.day < due) advance(w, w.day + 1, SECRET);

  syncNarrativeOutcomes(w);
  assert.equal(arc.resolverKind, 'npc');
  assert.ok(arc.resolverId && arc.resolverId !== player.id);
  const stories = narrativeStoriesFor(w, player.id, regionId);
  assert.equal(stories[0].attribution, 'fact');
  assert.equal(stories[0].verified, true);
});

test('expiration & branching escalation: unanswered shortage refunds escrow, raises unrest, records escalation', () => {
  const {w, r, regionId} = setupWestmark();
  emit(w, 'missing-shipment', {region: regionId, commodity: 'grain'});
  const [arc] = scanNarrativeTriggers(w, {regionId});
  const issuer = w.actors[arc.issuerId];
  const goldBeforeExpire = issuer.gold, escrow = w.missions[arc.missionId].escrow, unrest0 = r.unrest;

  while (w.day < arc.expiresDay) advance(w, w.day + 1, SECRET);
  syncNarrativeOutcomes(w);
  assert.equal(arc.status, 'expired');
  assert.equal(issuer.gold, goldBeforeExpire + escrow, 'unspent escrow conserved back to issuer');
  assert.equal(r.unrest, Math.min(100, unrest0 + 5), 'unanswered crisis increases unrest');
  assert.equal(arc.branchEscalation, 'supply-strain-persists');
});

test('privacy, read-only narrativeView & optional proseHook leakage guard', () => {
  const {w, regionId, player} = setupWestmark();
  emit(w, 'missing-shipment', {region: regionId, commodity: 'grain'});
  const [arc] = scanNarrativeTriggers(w, {regionId});
  const issuerName = w.actors[arc.issuerId].name;

  // Conceal the issuer AFTER creation -> neither narrativeView nor proseHook may leak the concealed name
  w.protectedHeirs = {h1: {heir: arc.issuerId, status: 'protected', parent: 'nobody'}};
  const before = JSON.stringify(w);
  const nv = narrativeView(w, player.id, {regionId});
  assert.equal(JSON.stringify(w), before, 'narrativeView never mutates world');
  assert.equal(nv.arcs[0].issuer, null);
  assert.equal(nv.arcs[0].story.text.includes(issuerName), false, 'concealed issuer redacted from story');

  // Optional proseHook that tries to inject concealed name is rejected and falls back cleanly
  const guarded = renderNarrativeTemplate(w, arc, {
    viewerId: player.id,
    proseHook: () => `Secretly ${issuerName} asked for help.`,
  });
  assert.equal(guarded.text.includes(issuerName), false, 'proseHook cannot leak concealed identity');

  // Benign proseHook works cleanly when safe
  const polished = renderNarrativeTemplate(w, arc, {
    viewerId: player.id,
    proseHook: (_s, txt) => txt + ' Lanterns burned late by the quay.',
  });
  assert.match(polished.text, /Lanterns burned late/);
});
