// Dated intelligence, not live sight (Nicholas, 2026-12-20). Held lands elsewhere no longer count as observed
// live: they send dated reports (visibility.js holdingReportTick: the holder's last visit, or an active steward or
// regent on the spot through the three-day courier). Agents report the caravans they saw, anonymously and dated.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {liveActivity, hashString} from '../atlas-live.js';
import {atlasSight, regionCaravans, reportedCaravans, SCOUT_DAYS} from '../atlas-sight.js';
import {observedRegions, holdingReportTick, regionsView, REPORT_DAYS} from '../visibility.js';
import {inspectArmy} from '../inspect-view.js';
import {networkTick} from '../intelligence.js';

const SECRET = 'dated-intelligence-secret-0123456789';
function world() {
  const w = seedWorld(); initializeGeography(w);
  const viewer = w.actors.mccray; viewer.kind = 'player'; viewer.soldiers = 0;
  const here = viewer.regionId, held = Object.keys(w.regions).find(r => r !== here);
  w.regions[held].owner = viewer.id;
  const adultIn = (region, skip = []) => Object.values(w.actors).find(a => a.alive && a.kind === 'npc' && a.age >= 25 && a.regionId === region && !skip.includes(a.id) && a.id !== 'mccray' && a.id !== 'rowan');
  return {w, viewer, here, held, adultIn};
}

test('a distant holding is not watched live: only where the player stands is observed', () => {
  const {w, viewer, here, held, adultIn} = world();
  assert.deepEqual([...observedRegions(w, viewer.id)], [here]);
  assert.equal(atlasSight(w, viewer.id).seen.has(held), false);
  const foe = adultIn(held); foe.soldiers = 120; foe.army = {levy: 120};
  // No report has ever come from the holding: the army there is simply unknown.
  const live = liveActivity(w, viewer.id);
  assert.ok(!live.items.some(i => i.actorId === foe.id), 'BEFORE (old canon) this army was drawn live; now it is not');
  assert.throws(() => inspectArmy(w, viewer.id, foe.id), /Not visible/);
});

test('the last report from a holding is drawn dated and stale, never live', () => {
  const {w, viewer, here, held, adultIn} = world();
  const foe = adultIn(held); foe.soldiers = 120; foe.army = {levy: 120};
  viewer.regionId = held; holdingReportTick(w);           // the holder visits on day 0
  viewer.regionId = here; w.day += 2; holdingReportTick(w); // then rides home
  foe.soldiers = 400; // grows after the report
  const item = liveActivity(w, viewer.id).items.find(i => i.actorId === foe.id);
  assert.ok(item, 'shown from the holding\u2019s report');
  assert.equal(item.stale, true); assert.equal(item.relation, 'reported'); assert.equal(item.source, 'holding');
  assert.equal(item.reportedDay, w.day - 2); assert.equal(item.strength, 'host', 'the size band as reported, not the live 400');
  assert.equal(item.motion, undefined); assert.equal(item.destination, null);
  const region = regionsView(w, viewer.id).find(r => r.id === held);
  assert.equal(region.reportedDay, w.day - 2);
  // Reports older than SCOUT_DAYS are no longer drawn as movers.
  w.day += SCOUT_DAYS; assert.ok(!liveActivity(w, viewer.id).items.some(i => i.actorId === foe.id));
});

test('a steward on the spot sends dated reports through the three-day courier', () => {
  const {w, viewer, held, adultIn} = world();
  holdingReportTick(w); // first report on record (nothing there yet)
  const steward = adultIn(held), foe = adultIn(held, [steward.id]);
  w.governance = {appointments: {[held]: {region: held, office: 'steward', ruler: viewer.id, advisor: steward.id, status: 'active'}}};
  const start = w.day; w.day = start + 1; foe.soldiers = 60; foe.army = {levy: 60}; holdingReportTick(w);
  assert.ok(!liveActivity(w, viewer.id).items.some(i => i.actorId === foe.id), 'the steward\u2019s dispatch is still on the road');
  w.day = start + 1 + REPORT_DAYS; holdingReportTick(w);
  const item = liveActivity(w, viewer.id).items.find(i => i.actorId === foe.id);
  assert.ok(item?.stale, 'it arrives, dated'); assert.equal(item.reportedDay, start + 1);
});

test('caravans in a holding report are anonymous and dated', () => {
  const {w, viewer, here, held, adultIn} = world();
  const merchant = adultIn(held);
  w.travel = {[merchant.id]: {destination: held, departed: w.day, due: w.day + 2, commercial: true}};
  viewer.regionId = held; holdingReportTick(w); viewer.regionId = here; w.day += 1;
  const live = liveActivity(w, viewer.id), text = JSON.stringify(live);
  const seen = live.items.filter(i => i.kind === 'caravan' && i.stale);
  assert.equal(seen.length, 1); assert.equal(seen[0].reportedDay, w.day - 1); assert.equal(seen[0].source, 'holding');
  assert.match(seen[0].shipper, /^Merchants of /); assert.equal(seen[0].to, null);
  assert.ok(!text.includes(merchant.id) && !text.includes(JSON.stringify(merchant.name)), 'no identity');
  assert.ok(!text.includes('merchant-' + hashString(merchant.id).toString(36)), 'no live caravan id either');
});

test('agents report the caravans they saw, anonymously, with no minors or concealed heirs', () => {
  const {w, viewer, here, adultIn} = world();
  const region = Object.keys(w.regions).find(r => r !== here && w.regions[r].owner !== viewer.id);
  const agent = adultIn(region), trader = adultIn(region, [agent.id]), child = adultIn(region, [agent.id, trader.id]), heir = adultIn(region, [agent.id, trader.id, child.id]);
  child.age = 12;
  w.protectedHeirs = {h: {status: 'protected', heir: heir.id, parent: 'someone-else', guardian: 'someone-else'}};
  const trip = {destination: region, departed: w.day, due: w.day + 2, commercial: true};
  w.travel = {[trader.id]: {...trip}, [child.id]: {...trip}, [heir.id]: {...trip}};
  w.routes = {shipment: {id: adultIn(here).id, status: 'traveling', from: region, to: region, good: 'wool', quantity: 7, due: w.day + 2}};
  w.intelligenceNetwork = {agents: {[agent.id]: {id: agent.id, owner: viewer.id, skill: 100, assignment: {region, due: w.day}}}, offers: {}, reports: [], buildings: {}, plans: [], serial: 0};
  w.regions[region].weather = {season: 'spring', condition: 'clear', harvest: 100, travel: 100, trade: 100, visibility: 100};
  networkTick(w, SECRET);
  const r = w.intelligenceNetwork.reports.find(x => x.owner === viewer.id);
  assert.equal(r.success, true);
  assert.equal(r.caravans.length, 2, 'the adult merchant and the shipment; never the child or the concealed heir');
  const text = JSON.stringify(r.caravans);
  for (const a of [trader, child, heir]) assert.ok(!text.includes(a.id) && !text.includes(JSON.stringify(a.name)));
  for (const c of r.caravans) assert.deepEqual(Object.keys(c).filter(k => !['kind', 'good', 'shipper', 'strength'].includes(k)), [], 'no cargo size, route or identity fields');
  assert.deepEqual(r.caravans.map(c => c.kind).sort(), ['caravan', 'caravan']);
  assert.ok(r.caravans.some(c => c.good === 'wool'), 'the good is public, as on the atlas');
  // On the atlas: drawn at the region, dated, stale; caravanless regions are not invented.
  const drawn = liveActivity(w, viewer.id).items.filter(i => i.stale && i.kind === 'caravan');
  assert.equal(drawn.length, 2); assert.ok(drawn.every(i => i.region === region && i.reportedDay === r.day && i.source === 'agent'));
  assert.equal(reportedCaravans(w, atlasSight(w, viewer.id)).length, 1);
  assert.equal(regionCaravans(w, region, [viewer.id]).length, 2);
});
