// Lane #37: the universal artwork holder (art-frame.js) and the dev-only art preview route (art-preview-dev.js).
// Every kind frames at its aspect with the entry's focal point; kinds with no approved art yet render the caller's
// fallback (never other art); portraits stay fail-closed; the preview route is 404 unless the dev switch is on, and
// a preview never enters the manifest or the public catalogue. The bound (rejected-for-shipping) pale gate is unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {ART_KINDS, KIND_ALIASES, resolveKind, frameSpec, artFrame, showable, mountPortrait, portraitArt} from '../art-frame.js';
import {artPreviewEnabled, artPreviewRoute, loadPreviews, previewEntry, validatePreview} from '../art-preview-dev.js';
import {createCinematicLibrary} from '../cinematic-art.js';
import {fromCatalogue} from '../cinematic-ui.js';
import {validateCinematicManifest} from '../cinematic-assign.js';
import {startServer} from './support/isolated-server.mjs';

const DELMONT = 'region-5-p0-c0-f0-fort', PALE_GATE = 'cine:settlement:804055f56a5af2d5';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const sha = b => createHash('sha256').update(b).digest('hex');

// a tiny DOM: enough for figure/div/img/span/figcaption trees
function fakeDoc() {
  const make = tag => {
    const n = {tagName: tag.toUpperCase(), children: [], dataset: {}, style: {cssText: ''}, className: '', isConnected: true, listeners: {},
      append(...k) { n.children.push(...k); }, replaceChildren(...k) { n.children = [...k]; },
      addEventListener(t, f) { n.listeners[t] = f; }, remove() { n.removed = true; },
      find(pred) { for (const c of n.children) { if (pred(c)) return c; const d = c.find?.(pred); if (d) return d; } return null; }};
    return n;
  };
  return {createElement: make};
}
const imgOf = fig => fig.find(c => c.tagName === 'IMG'), capOf = fig => fig.find(c => c.tagName === 'FIGCAPTION');
const ENTRY = {id: 'cine:settlement:aa', src: '/cinematic/f/derived/a-768.jpg', srcset: [{width: 320, url: '/cinematic/f/derived/a-320.jpg'}, {width: 768, url: '/cinematic/f/derived/a-768.jpg'}], width: 1024, height: 1024, placeholder: '#334455', alt: 'title'};

test('every kind has an aspect, a fit and a default focal; aliases cover the game\u2019s picture subjects', () => {
  const want = {portrait: '4 / 5', conversation: '1 / 1', settlement: '16 / 9', banner: '21 / 9', venue: '16 / 9', encounter: '16 / 9', historical: '3 / 2', item: '1 / 1', landmark: '16 / 9'};
  for (const [k, a] of Object.entries(want)) assert.equal(frameSpec(ENTRY, {kind: k}).aspect, a, k);
  assert.equal(frameSpec(ENTRY, {kind: 'item'}).fit, 'contain');
  for (const k of Object.keys(ART_KINDS).filter(k => k !== 'item')) assert.equal(frameSpec(ENTRY, {kind: k}).fit, 'cover', k);
  for (const [alias, kind] of [['castle', 'settlement'], ['village', 'settlement'], ['tavern', 'venue'], ['chapel', 'venue'], ['weapon', 'item'], ['heirloom', 'item'], ['equipment', 'item'], ['religious-site', 'landmark'], ['event', 'historical']])
    assert.equal(resolveKind(alias).name, kind, alias);
  assert.ok(Object.values(KIND_ALIASES).every(k => Object.hasOwn(ART_KINDS, k)));
  assert.equal(resolveKind('nonsense').name, 'settlement');
});

test('focal point: entry focal, caller override, invalid values ignored; srcset, sizes, lazy loading and alt', () => {
  assert.equal(frameSpec(ENTRY, {kind: 'portrait'}).position, '50% 22%', 'portrait default keeps the face');
  assert.equal(frameSpec({...ENTRY, focal: {x: .402, y: .71}}, {kind: 'banner'}).position, '40.2% 71%');
  assert.equal(frameSpec({...ENTRY, focal: {x: .4, y: .7}}, {kind: 'banner', focal: {x: .5, y: .42}}).position, '50% 42%', 'caller override wins');
  assert.equal(frameSpec({...ENTRY, focal: {x: 2, y: -1}}, {kind: 'settlement'}).position, '50% 50%');
  const s = frameSpec(ENTRY, {kind: 'settlement', alt: 'Castle Delmont'});
  assert.equal(s.srcset, '/cinematic/f/derived/a-320.jpg 320w, /cinematic/f/derived/a-768.jpg 768w');
  assert.equal(s.sizes, ART_KINDS.settlement.sizes); assert.equal(s.loading, 'lazy'); assert.equal(s.alt, 'Castle Delmont');
  assert.equal(frameSpec(ENTRY, {eager: true}).loading, 'eager');
  const fig = artFrame({...ENTRY, focal: {x: .25, y: .75}}, {kind: 'castle', alt: 'Castle Delmont', caption: 'Arrival illustration \u00b7 scope', doc: fakeDoc()});
  const img = imgOf(fig);
  assert.equal(fig.dataset.kind, 'settlement'); assert.equal(fig.dataset.art, 'approved');
  assert.equal(img.loading, 'lazy'); assert.equal(img.alt, 'Castle Delmont'); assert.equal(img.sizes, ART_KINDS.settlement.sizes);
  assert.match(img.style.cssText, /object-fit:cover;object-position:25% 75%/);
  assert.match(fig.children[0].style.cssText, /aspect-ratio:16 \/ 9/);
  assert.equal(capOf(fig).textContent, 'Arrival illustration \u00b7 scope');
  // maxHeight keeps the whole picture (narrower, centred); height is a fixed strip
  assert.match(artFrame(ENTRY, {kind: 'banner', maxHeight: '30vh', doc: fakeDoc()}).children[0].style.cssText, /max-width:calc\(30vh \* 2\.3333\)/);
  assert.match(artFrame(ENTRY, {kind: 'settlement', height: '200px', doc: fakeDoc()}).children[0].style.cssText, /height:200px/);
});

test('kinds with no approved art yet (item, encounter, historical) render the fallback cleanly, or nothing', () => {
  const art = fromCatalogue(createCinematicLibrary().publicCatalogue());
  assert.equal(art.historical({id: 1, type: 'battle'}), null, 'no approved historical art yet');
  for (const kind of ['item', 'weapon', 'encounter', 'historical', 'landmark']) {
    const fig = artFrame(null, {kind, alt: 'x', fallback: '<svg width="10" height="10"></svg>', doc: fakeDoc()});
    assert.equal(fig.dataset.art, 'fallback', kind);
    assert.ok(!imgOf(fig), 'no image, no broken image');
    assert.equal(fig.children[0].children[0].innerHTML, '<svg width="10" height="10"></svg>');
    assert.equal(artFrame(null, {kind, doc: fakeDoc()}), null, 'no fallback: no frame at all');
  }
  const fn = artFrame(undefined, {kind: 'item', fallback: () => ({tagName: 'CANVAS', style: {cssText: ''}}), doc: fakeDoc()});
  assert.equal(fn.children[0].children[0].tagName, 'CANVAS');
  // a broken file falls back to the procedural drawing
  const fig = artFrame(ENTRY, {kind: 'portrait', fallback: '<svg></svg>', doc: fakeDoc()});
  imgOf(fig).listeners.error(); assert.equal(fig.dataset.art, 'fallback');
});

test('never unapproved art: an entry that says it is not approved is refused; previews are always stamped', () => {
  for (const status of ['pending', 'rejected', 'unapproved', undefined]) assert.equal(showable({...ENTRY, approval: {status}}), false);
  assert.equal(showable({...ENTRY, approval: {status: 'approved'}}), true);
  assert.equal(frameSpec({...ENTRY, approval: {status: 'pending'}}), null);
  assert.equal(artFrame({...ENTRY, approval: {status: 'pending'}}, {doc: fakeDoc()}), null);
  assert.equal(showable({src: ''}), false); assert.equal(showable(null), false);
  const p = artFrame({...ENTRY, preview: true, note: 'dark gatehouse'}, {kind: 'banner', caption: undefined, doc: fakeDoc()});
  assert.equal(p.dataset.art, 'preview');
  assert.match(capOf(p).textContent, /^UNAPPROVED PREVIEW \u00b7 dark gatehouse$/);
  assert.match(capOf(artFrame({...ENTRY, preview: true}, {doc: fakeDoc()})).textContent, /^UNAPPROVED PREVIEW/);
});

test('portraits fail closed through the real gated endpoint: minors, provisional ages, hidden and unknown people keep the fallback', async () => {
  const cine = createCinematicLibrary();
  const world = {actors: {viewer: {id: 'viewer', age: 30}, delmont: {id: 'delmont', age: 40}, mccray: {id: 'mccray', age: 40}, 'npc-5-2': {id: 'npc-5-2', age: 15}, 'npc-5-3': {id: 'npc-5-3', age: 30, provisionalAge: true}}};
  const fetchImpl = async (url, {headers} = {}) => {
    const r = {status: 0, body: null, writeHead(s) { r.status = s; }, end(b) { r.body = b; }};
    cine.route({url, method: 'GET', headers: headers ?? {}}, r, {world, viewer: 'viewer', canSee: id => id !== 'mccray' && world.actors[id] && !(world.actors[id].age < 18 || world.actors[id].provisionalAge)});
    return {ok: r.status === 200, json: async () => JSON.parse(r.body)};
  };
  const shown = await portraitArt('delmont', 't', {fetchImpl});
  assert.ok(shown?.src?.startsWith('/cinematic/f/'));
  for (const id of ['npc-5-2', 'npc-5-3', 'mccray', 'nobody', '']) assert.equal(await portraitArt(id, 't', {fetchImpl}), null, id);
  assert.equal(await portraitArt('delmont', 't', {fetchImpl: async () => { throw Error('offline'); }}), null);
  const host = {isConnected: true, dataset: {}, children: [], replaceChildren(...k) { host.children = k; }};
  await mountPortrait(host, 'npc-5-2', {kind: 'conversation', size: 96, fallback: '<svg id="proc"></svg>', fetchImpl, doc: fakeDoc()});
  assert.equal(host.dataset.face, 'procedural'); assert.equal(host.children[0].dataset.art, 'fallback');
  await mountPortrait(host, 'delmont', {kind: 'conversation', size: 96, alt: 'Lord Delmont', fallback: '<svg></svg>', fetchImpl, doc: fakeDoc()});
  assert.equal(host.dataset.face, 'assigned'); assert.equal(imgOf(host.children[0]).alt, 'Lord Delmont');
  assert.match(host.children[0].children[0].style.cssText, /aspect-ratio:1 \/ 1/);
  // without a fallback the host keeps whatever it already drew until a portrait arrives
  const keep = {isConnected: true, dataset: {}, children: ['svg'], replaceChildren(...k) { keep.children = k; }};
  await mountPortrait(keep, 'mccray', {kind: 'avatar', size: 48, fetchImpl, doc: fakeDoc()});
  assert.deepEqual(keep.children, ['svg']);
});

test('callers are migrated: town header, arrival panel, people list and conversation portrait all go through ArtFrame', () => {
  const src = read('settlement-client.js');
  assert.doesNotMatch(src, /ui\.cinematicImage\(|ui\.portraitImage\(/, 'no caller builds its own <img> any more');
  assert.match(src, /AF\.artFrame\(shown, isArrival/);
  assert.match(src, /kind: 'banner'/); assert.match(src, /kind: venue \? 'venue' : 'settlement'/);
  assert.match(src, /mountPortrait\(host, id, \{kind: 'avatar', size, art: portraitArtFor\(id\)\}\)/);
  assert.match(src, /mountPortrait\(face, talk\.contact, \{kind: 'conversation', size: 96/);
  assert.match(src, /f\.portraitArt\(id, sessionToken\(\)\)/, 'portraits come only from the gated endpoint');
  assert.match(src, /fetch\('\/dev\/art-preview\/' \+ id \+ '\.json'/);
  assert.match(src, /p\.preview === true && p\.placeId === placeId/, 'a preview shows only at its own place');
});

test('focal is an optional, validated manifest field carried to the public catalogue', () => {
  const m = JSON.parse(read('assets/cinematic/manifest.json'));
  assert.deepEqual(validateCinematicManifest(m), []);
  const one = {...m, entries: m.entries.map((e, i) => i === 0 ? {...e, focal: {x: .3, y: .6}} : e)};
  assert.deepEqual(validateCinematicManifest(one), []);
  for (const focal of [{x: 2, y: .5}, {x: .5}, {x: .5, y: .5, z: 1}, 'center']) assert.ok(validateCinematicManifest({...m, entries: m.entries.map((e, i) => i === 0 ? {...e, focal} : e)}).some(x => /focal/.test(x)), JSON.stringify(focal));
});

const ON = {IRON_OATH_DEV_ART_PREVIEW: '1', NODE_ENV: 'development'};
function fakeRes() { const r = {status: 0, headers: {}, body: null, writeHead(s, h) { r.status = s; Object.assign(r.headers, h ?? {}); }, end(b) { r.body = b; }}; return r; }
const jsonFn = (res, status, body) => { res.status = status; res.body = body; };

test('dev art preview: 404 unless the dev switch is on; serves only files matching the committed sha256', () => {
  const dir = mkdtempSync(join(tmpdir(), 'iron-art-preview-'));
  try {
    const bytes = Buffer.from('fake jpeg bytes'), rec = {id: 'gate3-dark', dir: 'gate', kind: 'banner', placeId: DELMONT, status: 'unapproved', focal: {x: .4, y: .7}, width: 1680, height: 720,
      files: [{file: 'g-640.jpg', width: 640, sha256: sha(bytes)}, {file: 'g-1680.jpg', width: 1680, sha256: 'f'.repeat(64)}]};
    mkdirSync(join(dir, 'gate')); writeFileSync(join(dir, 'gate/g-640.jpg'), bytes); writeFileSync(join(dir, 'gate/g-1680.jpg'), 'tampered');
    const previews = () => ({byId: new Map([[rec.id, rec]]), problems: []}), env = {...ON, ART_PREVIEW_DIR: dir};
    const get = (url, e = env) => { const res = fakeRes(); assert.equal(artPreviewRoute({method: 'GET', url}, res, {env: e, json: jsonFn, previews}), true); return res; };
    assert.equal(artPreviewEnabled(env), true);
    for (const off of [{}, {...env, IRON_OATH_DEV_ART_PREVIEW: 'yes'}, {...env, NODE_ENV: 'production'}, {...env, RAILWAY_ENVIRONMENT: 'production'}, {...env, RAILWAY_SERVICE_ID: 'x'}, {...env, ART_PREVIEW_DIR: 'relative/dir'}, {...ON}]) {
      assert.equal(artPreviewEnabled(off), false, JSON.stringify(off));
      for (const url of ['/dev/art-preview/gate3-dark.json', '/dev/art-preview/f/gate3-dark/g-640.jpg']) assert.equal(get(url, off).status, 404, url + ' ' + JSON.stringify(off));
    }
    const j = get('/dev/art-preview/gate3-dark.json');
    assert.equal(j.status, 200);
    const p = JSON.parse(j.body).preview;
    assert.equal(p.preview, true); assert.equal(p.status, 'unapproved'); assert.equal(p.placeId, DELMONT); assert.deepEqual(p.focal, {x: .4, y: .7});
    assert.equal(p.srcset.length, 2); assert.equal(p.src, '/dev/art-preview/f/gate3-dark/g-1680.jpg');
    assert.equal(get('/dev/art-preview/f/gate3-dark/g-640.jpg').status, 200);
    assert.equal(get('/dev/art-preview/f/gate3-dark/g-1680.jpg').status, 404, 'bytes that do not match the record are never served');
    for (const url of ['/dev/art-preview/other.json', '/dev/art-preview/f/gate3-dark/..%2F..%2Fetc%2Fpasswd', '/dev/art-preview/f/gate3-dark/missing.jpg', '/dev/art-preview/']) assert.equal(get(url).status, 404, url);
    const post = fakeRes(); artPreviewRoute({method: 'POST', url: '/dev/art-preview/gate3-dark.json'}, post, {env, json: jsonFn, previews}); assert.equal(post.status, 404);
    assert.equal(artPreviewRoute({method: 'GET', url: '/cinematic/manifest.json'}, fakeRes(), {env, json: jsonFn, previews}), false, 'other routes untouched');
    // an ArtFrame of the preview is stamped
    assert.match(frameSpec(previewEntry(rec), {kind: 'banner'}).caption, /^UNAPPROVED PREVIEW/);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('the committed dark-gate preview record is valid, unapproved, and absent from the manifest and public catalogue', () => {
  const {byId, problems} = loadPreviews();
  assert.deepEqual(problems, []);
  const g = byId.get('gate3-dark');
  assert.equal(g.status, 'unapproved'); assert.equal(g.placeId, DELMONT); assert.equal(g.replaces, PALE_GATE); assert.equal(g.width / g.height, 21 / 9);
  assert.ok(g.focal.x > .3 && g.focal.x < .5 && g.focal.y > .6 && g.focal.y < .8, 'focal on the arch');
  assert.ok(validatePreview({...g, status: 'approved'}).length, 'a preview record can never claim approval');
  const m = JSON.parse(read('assets/cinematic/manifest.json')), hashes = new Set([g.master.sha256, ...g.files.map(f => f.sha256)]);
  assert.ok(!m.entries.some(e => hashes.has(e.sha256) || (e.derivatives ?? []).some(d => hashes.has(d.sha256))), 'not in the manifest');
  assert.equal(m.assignments.arrivals?.[DELMONT], undefined, 'RC #39: the pale gate is rejected for shipping and no longer bound'); assert.ok(PALE_GATE);
  assert.ok(!JSON.stringify(createCinematicLibrary().publicCatalogue()).includes('art-preview'));
});

test('real server: preview route is 404 by default; art-frame.js is served', {timeout: 60000}, async () => {
  const srv = await startServer({IRON_OATH_DEV_ART_PREVIEW: '', ART_PREVIEW_DIR: ''});
  try {
    for (const p of ['/dev/art-preview/gate3-dark.json', '/dev/art-preview/f/gate3-dark/gate3-v3-1-dark-presentation-640.jpg']) assert.equal((await fetch(srv.base + p)).status, 404, p);
    const r = await fetch(srv.base + '/art-frame.js');
    assert.equal(r.status, 200); assert.match(r.headers.get('content-type'), /javascript/); assert.match(await r.text(), /export function artFrame/);
  } finally { await srv.stop(); }
});
