// Lane #64: the cinematic page shell behind IRON_OATH_CINEMATIC_SHELL. Default off; only an exact "1" turns it on.
// Flag off is inert: page-shell.js is never loaded, and every rule it carries is scoped under body.ioCine, which only
// mountCinematicShell() adds. The hero uses approved catalogue art only (else the heraldic fallback, never other art).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, writeFileSync, mkdirSync, copyFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {FLAG_ENV, shellFlagOn, HERO_SKIP, SECTION_SCENE, heroArtFor, currentPlace, sideModel, armsSvg, CSS, mountCinematicShell} from '../page-shell.js';
import {cinematicGate, resetCinematicGate, ROUTES} from '../nav-shell.js';
import {createCinematicLibrary} from '../cinematic-art.js';
import {fromCatalogue} from '../cinematic-ui.js';
import {startServer} from './support/isolated-server.mjs';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const PAGES = ROUTES.map(r => r.page);

test('flag: default off; only an exact "1" turns it on', () => {
  assert.equal(FLAG_ENV, 'IRON_OATH_CINEMATIC_SHELL');
  for (const v of [undefined, '', '0', 'true', 'yes', 'on', ' 1', '1 ', '01', 1, true]) assert.equal(shellFlagOn({[FLAG_ENV]: v}), false, String(v));
  assert.equal(shellFlagOn({}), false); assert.equal(shellFlagOn(undefined), false);
  assert.equal(shellFlagOn({[FLAG_ENV]: '1'}), true);
  const server = read('server.js');
  assert.match(server, /'\/shell-flags'\)\{res\.setHeader\('Cache-Control','no-store'\);return json\(res,200,\{mapFlyout:process\.env\.IRON_OATH_MAP_FLYOUT==='1',cinematicShell:process\.env\.IRON_OATH_CINEMATIC_SHELL==='1'\}\)/);
  assert.match(server, /'\/page-shell\.js'\]\);/, 'module served from the client module allow-list');
});

test('GET /shell-flags: off by default and for "true"; on only for "1"', async () => {
  const saved = process.env[FLAG_ENV]; delete process.env[FLAG_ENV];
  try {
    for (const [env, want] of [[{IRON_OATH_MAP_FLYOUT: ''}, false], [{IRON_OATH_MAP_FLYOUT: '', [FLAG_ENV]: 'true'}, false], [{IRON_OATH_MAP_FLYOUT: '', [FLAG_ENV]: '1'}, true]]) {
      const s = await startServer(env);
      try {
        const r = await fetch(s.base + '/shell-flags');
        assert.equal(r.status, 200); assert.equal(r.headers.get('cache-control'), 'no-store');
        assert.deepEqual(await r.json(), {mapFlyout: false, cinematicShell: want}, JSON.stringify(env));
        const m = await fetch(s.base + '/page-shell.js'); assert.equal(m.status, 200); assert.match(m.headers.get('content-type'), /javascript/);
      } finally { await s.stop(); }
    }
  } finally { if (saved !== undefined) process.env[FLAG_ENV] = saved; }
});

test('flag-off identity: the gate never loads the shell module, and nav-shell adds nothing else', async () => {
  for (const reply of [{cinematicShell: false}, {}, {cinematicShell: 'true'}, {cinematicShell: 1}, null]) {
    resetCinematicGate(); let loads = 0, calls = 0;
    const out = await cinematicGate({fetchImpl: async u => { calls++; assert.equal(u, '/shell-flags'); return {ok: reply !== null, json: async () => reply}; }, load: async () => { loads++; return {}; }});
    assert.equal(out, null); assert.equal(loads, 0, JSON.stringify(reply)); assert.equal(calls, 1);
  }
  resetCinematicGate(); let loads = 0;
  await cinematicGate({fetchImpl: async () => { throw Error('offline'); }, load: async () => { loads++; }}); assert.equal(loads, 0, 'network failure = off');
  resetCinematicGate(); loads = 0;
  const on = await cinematicGate({fetchImpl: async () => ({ok: true, json: async () => ({cinematicShell: true})}), load: async () => { loads++; return {ok: 1}; }});
  assert.deepEqual(on, {ok: 1}); assert.equal(loads, 1);
  resetCinematicGate();
  // nav-shell: the only new reference to the shell is the gated dynamic import; no ioCine class/CSS lives there.
  const nav = read('nav-shell.js');
  assert.equal((nav.match(/import\('\/page-shell\.js/g) ?? []).length, 1, 'one gated dynamic import');
  assert.doesNotMatch(nav, /ioCine(?!matic)/);
  assert.doesNotMatch(read('mobile.html'), /ioCine(?!matic)|page-shell/, 'mobile.html itself is unchanged apart from the cache key');
});

test('flag-off identity: every shell CSS rule is scoped under body.ioCine (inert without the class)', () => {
  const css = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [];
  const walk = text => { // flatten @media blocks
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i); if (open < 0) break;
      const head = text.slice(i, open).trim();
      if (head.startsWith('@media')) { let depth = 1, j = open + 1; while (depth) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; } walk(text.slice(open + 1, j - 1)); i = j; continue; }
      const close = text.indexOf('}', open); selectors.push(head); i = close + 1;
    }
  };
  walk(css);
  assert.ok(selectors.length > 40, 'parsed ' + selectors.length);
  const split = g => { const out = []; let d = 0, cur = ''; for (const ch of g) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
  for (const group of selectors) for (const sel of split(group)) {
    if (sel.trim().startsWith('@keyframes') || /^(from|to|\d+%)$/.test(sel.trim())) continue;
    assert.match(sel.trim(), /^(body\.ioCine|body\.ioShell\.ioCine|:where\(body\.ioCine)/, 'unscoped selector: ' + sel);
  }
});

test('mountCinematicShell adds the layout classes, the style and the side column only when called', async () => {
  const doc = fakeDoc();
  assert.equal(doc.body.classList.contains('ioCine'), false); assert.equal(doc.head.children.length, 0);
  const ok = await mountCinematicShell({s: {actor: {id: 'a1', name: 'Aldric', age: 20, gold: 300}, day: 3, region: {name: 'Ashford'}, weather: {season: 'spring'}}}, {doc});
  assert.equal(ok, true);
  assert.equal(doc.body.classList.contains('ioCine'), true);
  assert.equal(doc.getElementById('main').classList.contains('ioCineLayout'), true);
  assert.equal(doc.head.children[0].id, 'ioCineCss');
  assert.ok(doc.getElementById('ioCineSide'), 'context column');
});

// ---- hero art: approved only ----
const lib = createCinematicLibrary(); // the real, hash-verified approved library (assets/cinematic)
const art = fromCatalogue(lib.publicCatalogue());
const approved = new Set(lib.manifest.entries.filter(e => e.approval?.status === 'approved').map(e => e.id));
const PLACES = [null, {id: 'region-5-p0-c0-f0-fort', type: 'fortress', terrain: 'coast'}, {id: 'x-city', type: 'city', terrain: 'river'}, {id: 'x-v', type: 'village'}, {id: 'x-m', type: 'fortress', terrain: 'mountains'}];
const REGIONS = [null, {name: 'Ashford', season: 'spring'}, {name: 'Westmark', season: 'winter'}, {name: 'Nowhere'}];

test('the hero picks only approved catalogue images, or nothing (heraldic fallback)', () => {
  assert.ok(approved.size >= 10);
  let picked = 0, empty = 0;
  for (const page of PAGES) for (const place of PLACES) for (const region of REGIONS) {
    const a = heroArtFor(art, page, {place, region});
    if (HERO_SKIP.has(page)) { assert.equal(a, null, page); continue; }
    if (!a) { empty++; continue; }
    picked++;
    assert.ok(approved.has(a.id), page + ' picked ' + a.id);
    assert.match(a.src, /^\/cinematic\/f\/derived\/[0-9a-f]{64}-\d+\.jpg$/, 'served by the cinematic library');
    assert.ok(!/portrait/.test(a.category), 'never a person\u2019s portrait as a banner');
  }
  assert.ok(picked > 100, 'most pages get art'); assert.ok(empty > 0, 'and with no place a non-scene page falls back');
  assert.equal(heroArtFor(null, 'Overview', {place: PLACES[1]}), null, 'no catalogue: fallback, never other art');
  // scenes name only venues/terrains the approved library holds
  for (const [page, sc] of Object.entries(SECTION_SCENE)) {
    assert.ok(PAGES.includes(page), 'known page ' + page);
    const a = heroArtFor(art, page, {});
    assert.ok(a && approved.has(a.id), page + ' scene resolves to approved art');
  }
});

test('unapproved art never reaches the hero, even when it is the best tag match', () => {
  const root = mkdtempSync(join(tmpdir(), 'cine64-'));
  try {
    const src = new URL('../assets/cinematic/', import.meta.url).pathname;
    const m = JSON.parse(readFileSync(join(src, 'manifest.json'), 'utf8'));
    mkdirSync(join(root, 'derived'));
    for (const e of m.entries) for (const d of e.derivatives ?? []) copyFileSync(join(src, d.file), join(root, d.file));
    // every entry rejected or pending: nothing is servable, so every hero falls back
    for (const e of m.entries) e.approval = {...e.approval, status: e.category === 'dialogue-background' ? 'rejected' : 'pending'};
    writeFileSync(join(root, 'manifest.json'), JSON.stringify(m));
    const l2 = createCinematicLibrary({root}), a2 = fromCatalogue(l2.publicCatalogue());
    assert.equal(l2.publicCatalogue().entries.length, 0);
    for (const page of PAGES) for (const place of PLACES) assert.equal(heroArtFor(a2, page, {place, region: REGIONS[2]}), null, page);
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('current place, side column model and arms are pure and safe', () => {
  const ex = {location: 't1', places: [{id: 'c1', type: 'city', name: 'Ashford'}, {id: 't1', type: 'tavern', name: 'The Boar', parent: 'c1'}]};
  assert.equal(currentPlace(ex).id, 'c1');
  assert.equal(currentPlace({location: 'c1', places: ex.places}).id, 'c1');
  assert.deepEqual(currentPlace({location: 'region-1', places: ex.places}), {id: 'c1', type: 'city', name: 'Ashford', regional: true}, 'in open country: the realm seat, marked regional');
  assert.equal(currentPlace({location: 'region-1', places: [ex.places[1]]}), null);
  assert.equal(sideModel({actor: {}, region: {name: 'Ashford'}}, {place: {name: 'Redwoodham', regional: true}}).where, 'Ashford', 'a regional seat is never shown as where you are');
  assert.equal(currentPlace(null), null);
  const m = sideModel({actor: {id: 'a', name: 'Aldric', age: 20, gold: 300, food: 100, soldiers: 0}, day: 4, region: {name: 'Ashford'}, weather: {season: 'spring'}},
    {place: {name: 'Redwoodham'}, have: new Set(['Map', 'Market', 'Overview']), current: 'Market'});
  assert.equal(m.where, 'Redwoodham, Ashford'); assert.equal(m.when, 'Day 4 · spring');
  assert.deepEqual(m.links.map(l => l.page), ['Map'], 'only existing pages, never the current one');
  assert.deepEqual(m.stats.map(s => s[0]), ['Gold', 'Provisions', 'Soldiers']);
  assert.match(armsSvg({field: 'or', colours: {field: '#d4a73a', other: '#2d4a8a'}, division: 'per-pale'}), /fill="#d4a73a"/);
  assert.doesNotMatch(armsSvg({field: '"><script>', other: 'x'}), /script/, 'tincture names are never injected');
});

test('phone tap-target rules cover the listed surfaces and leave Gravity\u2019s files alone', () => {
  const phone = CSS.slice(CSS.indexOf('@media (max-width:899px)'));
  for (const sel of ['.ioCtl', '.ioHudBtns button', '.ioKitSheet:not(:has(.ioInspect)) .ioBtn', '.ioKitSheet input[type=checkbox]', '.ioBell', '.ioCrumb .ioIconBtn', '.ioSheet .ioSec', '.ioAccountList button'])
    assert.ok(phone.includes('body.ioCine ' + sel), sel);
  assert.doesNotMatch(CSS.replace(':not(:has(.ioInspect))', ''), /ioWardrobe|ioDoll|paperdoll|ioInspect|ioFly/i, 'wardrobe, paper doll, inspect and flyout are Gravity\u2019s');
  for (const f of ['paperdoll.js', 'wardrobe-ui.js', 'inspect-ui.js']) assert.doesNotMatch(read(f), /ioCine|page-shell/, f);
});

// ---- a tiny DOM, enough for mountCinematicShell's first pass ----
function fakeDoc() {
  const byId = {};
  const make = tag => {
    const set = new Set();
    const n = {tagName: tag.toUpperCase(), children: [], dataset: {}, style: {cssText: ''}, attrs: {}, textContent: '', innerHTML: '', _id: '',
      classList: {add: c => set.add(c), contains: c => set.has(c), remove: c => set.delete(c)},
      get className() { return [...set].join(' '); }, set className(v) { set.clear(); String(v).split(/\s+/).filter(Boolean).forEach(c => set.add(c)); },
      get id() { return n._id; }, set id(v) { n._id = v; byId[v] = n; },
      append(...k) { n.children.push(...k); }, prepend(...k) { n.children.unshift(...k); }, replaceChildren(...k) { n.children = [...k]; },
      setAttribute(k, v) { n.attrs[k] = v; }, querySelector: () => null, after() {}, remove() {}};
    return n;
  };
  const doc = {createElement: make, head: make('head'), body: make('body'), getElementById: id => byId[id] ?? null};
  const main = make('main'); main.id = 'main'; doc.body.append(main);
  return doc;
}
