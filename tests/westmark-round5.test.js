// Westmark round 5: yards (density without touching the walk graph), light sets by the server's hour and weather.
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedWorld} from '../world.js';
import {settlementView} from '../settlement-view.js';
import {settlementMap, walkPath} from '../settlement-map.js';
import {isoLayout} from '../iso-layout.js';
import {yardsOf} from '../iso-town.js';

let W;
const layout = id => { W ??= (() => { const w = seedWorld(600); return {w, me: Object.values(w.actors).find(a => a.alive && a.age >= 25 && a.regionId === 'region-5')}; })(); const v = settlementView(W.w, W.me.id, id), m = settlementMap(v); return {v, m, L: isoLayout(v, m)}; };

test('yards fill the lawns beside and behind houses, never a lane, the square, a footprint, a garden or a door approach; deterministic; walking unchanged', () => {
  for (const id of ['region-5-p0-c0-f0-city', 'region-5-p2-c2-f0-city']) {
    const {m, L} = layout(id), y = yardsOf(L), again = yardsOf(layout(id).L);
    assert.ok(y.length >= 5, id + ' yards ' + y.length);
    assert.deepEqual(y.map(x => x.cells), again.map(x => x.cells), 'same place, same yards');
    const doorNear = (c, r) => L.buildings.some(b => Math.abs(b.door[0] - c) <= 1 && Math.abs(b.door[1] - r) <= 1);
    const inFoot = (c, r) => L.buildings.some(b => c >= b.tx && c < b.tx + b.tw && r >= b.ty && r < b.ty + b.th);
    const inGarden = (c, r) => L.gardens.some(g => c >= g.c && c < g.c + g.w && r >= g.r && r < g.r + g.h);
    const seen = new Set();
    for (const yard of y) for (const [c, r] of yard.cells) {
      assert.ok(!L.roadAt(c, r) && !L.plazaAt(c, r) && !inFoot(c, r) && !inGarden(c, r) && !doorNear(c, r), id + ' yard cell ' + c + ',' + r);
      assert.ok(!seen.has(c + ',' + r), 'one owner per cell'); seen.add(c + ',' + r);
      const b = yard.foot; assert.ok(r < b.ty + b.th, 'never in front of the house');
    }
    // the walk graph is the map's own: lanes between every pair of doors still route
    const doors = L.buildings.filter(b => b.kind !== 'well').map(b => [b.door[0], Math.min(m.rows - 1, b.door[1])]);
    for (let i = 1; i < Math.min(doors.length, 12); i++) assert.ok(walkPath(m, doors[0], doors[i]), 'path ' + i);
  }
});
