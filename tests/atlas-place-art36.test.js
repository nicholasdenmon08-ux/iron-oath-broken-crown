// Lane #36: the atlas place card shows the settlement's approved illustration, picked exactly as the town header
// picks it, only for places /inspect has shown the player, and falls back to the old card when there is no art.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {seedWorld} from '../world.js';
import {initializeGeography} from '../geography.js';
import {settlementView} from '../settlement-view.js';
import {inspectPlace} from '../inspect-view.js';
import {createCinematicLibrary} from '../cinematic-art.js';
import {fromCatalogue, settlementArtFor, atlasPlaceArt} from '../cinematic-ui.js';

const SETTLEMENTS = ['city', 'fiefdom', 'fortress', 'village', 'religious'];
const catalogue = createCinematicLibrary().publicCatalogue();
const art = fromCatalogue(catalogue);

test('the atlas card picks the same approved picture as the town header for every settlement', () => {
  const w = seedWorld(); initializeGeography(w);
  const viewer = Object.values(w.actors).find(a => a.alive && a.kind !== 'npc') ?? Object.values(w.actors).find(a => a.alive);
  let shown = 0, checked = 0;
  for (const p of Object.values(w.geography.places).filter(p => SETTLEMENTS.includes(p.type))) {
    let town; try { town = settlementView(w, viewer.id, p.id); } catch { continue; }
    const card = atlasPlaceArt(art, inspectPlace(w, viewer.id, p.id)), header = settlementArtFor(art, town.place, town.region);
    assert.equal(card?.id ?? null, header?.id ?? null, p.id);
    checked++; if (card) shown++;
  }
  assert.ok(checked > 50 && shown > 0, `checked ${checked}, shown ${shown}`);
  const fort = inspectPlace(w, viewer.id, 'region-5-p0-c0-f0-fort');
  assert.equal(atlasPlaceArt(art, fort)?.id, catalogue.assignments.places['region-5-p0-c0-f0-fort'], 'the explicit assignment wins');
});

test('no art keeps the old card; kingdoms and buildings get none', () => {
  const none = fromCatalogue({entries: [], assignments: {}});
  const v = {place: {id: 'x', name: 'X', type: 'city', terrain: 'river', building: null}, kingdom: {name: 'Westmark', season: 'summer'}};
  assert.equal(atlasPlaceArt(none, v), null);
  assert.ok(atlasPlaceArt(art, v), 'a city with art gets a picture');
  assert.equal(atlasPlaceArt(art, {...v, place: {...v.place, type: 'kingdom'}}), null);
  assert.equal(atlasPlaceArt(art, {...v, place: {...v.place, building: {id: 'b', name: 'Hall', type: 'hall'}}}), null);
  assert.equal(atlasPlaceArt(art, null), null);
  assert.equal(atlasPlaceArt(art, {error: 'Not visible'}), null);
});

test('only approved, unscoped settlement art can appear, and only after /inspect answers', () => {
  const manifest = JSON.parse(readFileSync(new URL('../assets/cinematic/manifest.json', import.meta.url), 'utf8'));
  const byId = new Map(manifest.entries.map(e => [e.id, e]));
  for (const e of catalogue.entries.filter(e => e.category === 'settlement')) {
    const m = byId.get(e.id);
    assert.equal(m.approval.status, 'approved', e.id);
    // RC #39 (with #37): scoped art (e.g. the gatehouse concept) is in the catalogue for explicit bindings only and
    // never in the fallback pool the atlas card and town header pick from.
    if (m.approval.scope !== undefined) assert.ok(!art.lib.byCategory.settlement.some(x => x.id === e.id), e.id + ' is scoped art and must never be a fallback');
  }
  const src = readFileSync(new URL('../inspect-ui.js', import.meta.url), 'utf8');
  assert.ok(src.indexOf("api('/inspect?kind=") < src.indexOf('body.unshift(placeArt(v))'), 'art is added only after the server answered');
  assert.match(src, /if \(!img\) return fig\.remove\(\)/, 'no art: the card is unchanged');
  assert.doesNotMatch(src.slice(src.indexOf('function placeArt')), /provenance|prompt|generator/, 'caption never exposes how art was made');
});
