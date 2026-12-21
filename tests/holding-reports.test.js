// Distant holdings report; they are not watched live (Nicholas, 2026-12-20).
import test from 'node:test';
import assert from 'node:assert/strict';
import {holdingReportTick, regionsView, REPORT_DAYS} from '../visibility.js';

function world() {
  return {day: 10, travel: {}, governance: {appointments: {}},
    regions: {home: {id: 'home', name: 'Home', realm: 'R', owner: 'p', unrest: 5, loyalty: 70, market: {food: 30}, fortification: 40},
      far: {id: 'far', name: 'Far', realm: 'R', owner: 'p', unrest: 10, loyalty: 60, market: {food: 20}, fortification: 50},
      other: {id: 'other', name: 'Other', realm: 'S', owner: 'npc', unrest: 99, loyalty: 1, market: {food: 1}, fortification: 99}},
    actors: {p: {id: 'p', alive: true, kind: 'player', regionId: 'home'}, npc: {id: 'npc', alive: true, kind: 'npc', regionId: 'other'},
      st: {id: 'st', alive: true, kind: 'npc', regionId: 'far'}}};
}
const view = (w, r) => regionsView(w, 'p').find(x => x.id === r);

test('a distant holding shows its last report, not its live state', () => {
  const w = world(); holdingReportTick(w);
  w.regions.far.unrest = 80; w.regions.far.market.food = 0; w.day = 11; holdingReportTick(w);
  const far = view(w, 'far');
  assert.equal(far.unrest, 10); assert.equal(far.market.food, 20); assert.equal(far.reportedDay, 10);
  assert.equal(view(w, 'home').unrest, 5, 'where the player stands is seen live'); assert.equal(view(w, 'home').reportedDay, undefined);
  assert.equal(view(w, 'other').unrest, undefined, 'someone else\u2019s distant region stays concealed');
});

test('visiting a holding refreshes its report', () => {
  const w = world(); holdingReportTick(w);
  w.regions.far.unrest = 80; w.actors.p.regionId = 'far'; w.day = 12; holdingReportTick(w);
  assert.equal(view(w, 'far').unrest, 80, 'present: live');
  w.actors.p.regionId = 'home'; w.regions.far.unrest = 90; w.day = 13; holdingReportTick(w);
  assert.equal(view(w, 'far').unrest, 80); assert.equal(view(w, 'far').reportedDay, 12);
});

test('an active steward on the spot sends reports that take the courier\u2019s three days', () => {
  const w = world(); holdingReportTick(w);
  w.governance.appointments.far = {region: 'far', office: 'steward', ruler: 'p', advisor: 'st', status: 'active'};
  w.regions.far.unrest = 40; w.day = 11; holdingReportTick(w);
  assert.equal(view(w, 'far').unrest, 10, 'the dispatch is still on the road');
  w.regions.far.unrest = 55; w.day = 11 + REPORT_DAYS; holdingReportTick(w);
  assert.equal(view(w, 'far').unrest, 40, 'the report written on day 11 arrives'); assert.equal(view(w, 'far').reportedDay, 11);
  w.governance.appointments.far.status = 'revoked'; w.regions.far.unrest = 70; w.day += 2 * REPORT_DAYS; holdingReportTick(w); holdingReportTick(w);
  assert.ok(view(w, 'far').unrest !== 70, 'without a steward no fresh state arrives');
});

test('NPC-held regions keep no reports', () => {
  const w = world(); holdingReportTick(w);
  assert.deepEqual(Object.keys(w.holdingReports), ['p']);
});
