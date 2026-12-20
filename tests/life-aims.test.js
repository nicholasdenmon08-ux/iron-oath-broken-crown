// Long-term NPC aims: multi-year goals that drive real choices through existing validated actions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {lifeAimTick, adoptAim, AIM_DAYS} from '../ambition.js';
import {intentionTick} from '../intentions.js';
import {financialSnapshot} from '../alpha-integrity.js';

const SECRET = 'aims-secret-0123456789';
const week = w => { const start = w.day; for (let d = 0; d < 7; d++) { w.day = start + d; lifeAimTick(w); } w.day = start + 7; };
const npc = (w, id, patch) => Object.assign(w.actors[id], {age: 30, ...patch});

test('every autonomous adult NPC adopts one aim from their lifelong ambition; players and Rowan never do', () => {
  const w = seedWorld(); w.day = 1;
  const p = npc(w, 'npc-0-2', {kind: 'player', accountId: 'acct-1', ambition: 'wealth'});
  const r = w.actors.rowan;
  week(w);
  const adults = Object.values(w.actors).filter(a => a.alive && a.kind === 'npc' && a.id !== 'rowan' && !a.accountId && a.age >= 18);
  assert.ok(adults.length > 100);
  assert.ok(adults.every(a => a.intentions?.aim || a.intentions?.aims?.length), 'each has an aim (or has already closed one)');
  assert.equal(p.intentions?.aim, undefined); assert.equal(r?.intentions?.aim, undefined);
  const goals = new Set(adults.map(a => a.intentions.aim?.goal ?? a.intentions.aims.at(-1).goal));
  assert.ok(goals.size >= 4, [...goals].join());
  assert.ok(adults.every(a => !a.intentions.aim || a.intentions.aim.review === a.intentions.aim.since + AIM_DAYS));
});

test('wealth: the weekly intention becomes saving, so the NPC stops buying reputation until the purse is reached', () => {
  const w = seedWorld(); w.day = 7;
  const a = npc(w, 'npc-0-1', {ambition: 'wealth', gold: 200, regionId: 'region-0'}); w.regions['region-0'].unrest = 10;
  const b = npc(w, 'npc-0-3', {ambition: 'influence', gold: 200, regionId: 'region-0'});
  adoptAim(w, a); adoptAim(w, b);
  assert.equal(a.intentions.aim.target, 300);
  intentionTick(w, SECRET);
  assert.equal(a.intentions.goal, 'save'); assert.equal(a.gold, 200);
  assert.equal(b.intentions.goal, 'build reputation'); assert.equal(b.gold, 190);
  a.gold = 310; w.day = 14; intentionTick(w, SECRET); assert.notEqual(a.intentions.goal, 'save');
});

test('land: an NPC buys a free home or farm in their own region through the estate market, conserving gold', () => {
  const w = seedWorld(); w.day = 1;
  const a = npc(w, 'npc-0-1', {ambition: 'security', gold: 400, regionId: 'region-0'});
  const gold = financialSnapshot(w).trackedTotal;
  for (let i = 0; i < 2; i++) week(w);
  const owned = Object.values(w.estates?.records ?? {}).filter(r => r.owner === a.id);
  assert.equal(owned.length, 1); assert.equal(owned[0].kind, 'farm');
  assert.equal(w.geography.places[owned[0].place].region, 'region-0');
  assert.equal(a.gold, 280);
  assert.equal(financialSnapshot(w).trackedTotal, gold);
  week(w); assert.equal(a.intentions.aims.at(-1).outcome, 'achieved');
  const influence = a.influence ?? 0;
  for (let i = 0; i < 4; i++) week(w);
  assert.equal(a.intentions.aims.filter(x => x.goal === 'land').length, 1, 'land once held is not re-won every week');
  assert.equal(a.intentions.aim.goal, 'wealth'); assert.equal(a.influence ?? 0, influence);
});

test('a thwarted noble with a bloodline basis founds a claim; vassals with grievances rally; it is pressed only against an NPC', () => {
  const w = seedWorld(); w.day = 1;
  const crown = w.actors[w.regions['region-0'].owner]; crown.kind = 'npc'; // an ordinary NPC lord (canonical authorities are exempt, below)
  const a = npc(w, 'npc-0-1', {ambition: 'influence', rank: 3, regionId: 'region-0', parentIds: [crown.id], gold: 500});
  adoptAim(w, a); a.intentions.aim.review = 2; // two years pass without an office
  for (const id of ['npc-0-3', 'npc-0-4', 'npc-0-5']) { npc(w, id, {regionId: 'region-0'}); (w.fealty ??= {})[id] = {lord: crown.id, loyalty: 30}; }
  crown.regionId = 'region-0';
  week(w);
  assert.equal(a.intentions.aims.at(-1).outcome, 'thwarted');
  const c = Object.values(w.succession?.claims ?? {}).find(c => c.claimant === a.id);
  assert.ok(c, 'claim founded'); assert.equal(c.foundedBy, 'thwarted ambition');
  week(w);
  assert.ok(c.support.length >= 2, 'discontented vassals recognise the claim');
  assert.equal(w.regions['region-0'].owner, crown.id, 'not pressed without military superiority (succession rules)');
  a.soldiers = (crown.soldiers ?? 0) + 50; const gold = financialSnapshot(w).trackedTotal;
  week(w);
  assert.equal(c.status, 'enforced'); assert.equal(w.regions['region-0'].owner, a.id);
  assert.equal(financialSnapshot(w).trackedTotal, gold, 'the 50-gold enforcement fee moves to the treasury, nothing created');
  // Against a player incumbent the claim is never founded.
  const w2 = seedWorld(); w2.day = 1; const crown2 = w2.actors[w2.regions['region-0'].owner];
  crown2.kind = 'player'; crown2.accountId = 'acct-9';
  const b = npc(w2, 'npc-0-1', {ambition: 'influence', rank: 3, regionId: 'region-0', parentIds: [crown2.id]});
  adoptAim(w2, b); b.intentions.aim.review = 2; week(w2);
  assert.equal(Object.values(w2.succession?.claims ?? {}).filter(c => c.claimant === b.id).length, 0);
  assert.equal(w2.regions['region-0'].owner, crown2.id);
  // Nor against a canonical authority (crown) until Nicholas decides otherwise.
  const w3 = seedWorld(); w3.day = 1; const crown3 = w3.actors[w3.regions['region-0'].owner]; crown3.kind = 'authority';
  const c3 = npc(w3, 'npc-0-1', {ambition: 'influence', rank: 3, regionId: 'region-0', parentIds: [crown3.id]});
  adoptAim(w3, c3); c3.intentions.aim.review = 2; week(w3);
  assert.equal(Object.values(w3.succession?.claims ?? {}).filter(c => c.claimant === c3.id).length, 0, 'no NPC claim against a canonical crown');
});

test('aims are deterministic and spread across the week (one-seventh of NPCs reviewed per day)', () => {
  const w = seedWorld(); w.day = 1; lifeAimTick(w);
  const n = Object.values(w.actors).filter(a => a.intentions?.aim).length, adults = Object.values(w.actors).filter(a => a.kind === 'npc' && a.age >= 18).length;
  assert.ok(n > 0 && n < adults / 3, `${n} of ${adults}`);
  const w2 = seedWorld(); w2.day = 1; lifeAimTick(w2);
  assert.deepEqual(Object.values(w2.actors).map(a => a.intentions?.aim?.goal ?? null), Object.values(w.actors).map(a => a.intentions?.aim?.goal ?? null));
});
