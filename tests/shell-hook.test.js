// Lane #60: the map-shell hook (window.IronShell) for the wardrobe flyout. Node-level contract + HTTP flag tests.
// The real-browser proof (map identity, camera/selection/route restore, polling, flag off) is scripts/shell-hook-shots.mjs;
// run it from here with SHELL_HOOK_CHROME=1 (needs Chrome; it starts its own temporary world).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync, mkdtempSync, rmSync} from 'node:fs';
import {spawn, spawnSync} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }
async function startServer(env) {
  const dir = await mkdtemp(join(tmpdir(), 'iron-shell60-')), port = await freePort(), base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server.js'], {env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'test-world-secret-123456789', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', NODE_ENV: 'development', IRON_OATH_MAP_FLYOUT: '', IRON_OATH_CINEMATIC_SHELL: '', ...env}, stdio: ['ignore', 'ignore', 'pipe']});
  let stderr = ''; child.stderr.on('data', c => { stderr = (stderr + c).slice(-4000); });
  for (let i = 0; i < 300; i++) { if (child.exitCode !== null) throw Error('server exited: ' + stderr); try { if ((await fetch(base)).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  return {base, async stop() { if (child.exitCode === null) { const e = once(child, 'exit'); child.kill(); await e; } await rm(dir, {recursive: true, force: true}); }};
}

test('flag off by default: /shell-flags says false and the flyout is not mounted by the shell', {timeout: 60000}, async () => {
  const off = await startServer({});
  try {
    const r = await fetch(off.base + '/shell-flags'); assert.equal(r.status, 200); assert.match(r.headers.get('cache-control'), /no-store/);
    assert.deepEqual(await r.json(), {mapFlyout: false, cinematicShell: false});
    const js = await fetch(off.base + '/wardrobe-flyout.js'); assert.equal(js.status, 200); assert.match(js.headers.get('content-type'), /javascript/);
  } finally { await off.stop(); }
  const on = await startServer({IRON_OATH_MAP_FLYOUT: '1'});
  try { assert.deepEqual(await (await fetch(on.base + '/shell-flags')).json(), {mapFlyout: true, cinematicShell: false}); } finally { await on.stop(); }
  // anything but exactly "1" is off
  const odd = await startServer({IRON_OATH_MAP_FLYOUT: 'true'});
  try { assert.deepEqual(await (await fetch(odd.base + '/shell-flags')).json(), {mapFlyout: false, cinematicShell: false}); } finally { await odd.stop(); }
  // the only code path that loads the flyout module sits behind the flag
  const nav = read('nav-shell.js');
  assert.match(nav, /if \(!flags\.mapFlyout\) return;[\s\S]*import\('\/wardrobe-flyout\.js/);
  assert.equal((nav.match(/wardrobe-flyout\.js/g) ?? []).length, 1);
  for (const f of ['mobile.html', 'integration-ui.js', 'atlas-client.js']) assert.doesNotMatch(read(f), /wardrobe-flyout/, f + ' must not load the flyout');
});

test('IronShell contract: mountFlyout / saveView / restoreView, map never remounted by the hook', () => {
  const nav = read('nav-shell.js'), atlas = read('atlas-client.js');
  assert.match(nav, /window\.IronShell = \{mountFlyout, saveView, restoreView\}/);
  assert.match(atlas, /saveView\(\) \{/); assert.match(atlas, /restoreView\(v\) \{/); assert.match(atlas, /window\.IronAtlas = instance/);
  // exactly one MapLibre construction, and the hook never reconstructs or removes it
  assert.equal((atlas.match(/new maplibregl\.Map\(/g) ?? []).length, 1);
  const hook = atlas.slice(atlas.indexOf('saveView() {'), atlas.indexOf('self: {setFigure'));
  assert.doesNotMatch(hook, /new maplibregl|\.remove\(\)|mountAtlas|fetch\(|api\(|poll|clearTimeout|setInterval/);
  // restore is camera + selection + routes only; today's active-route progress is never rolled back
  assert.match(hook, /jumpTo/); assert.match(hook, /io-route-preview/); assert.match(hook, /never rolled back/);
});

test('saveView/restoreView delegate to the one live atlas and are null-safe', async () => {
  const calls = [];
  globalThis.window = globalThis; globalThis.localStorage = {getItem: () => null, setItem() {}};
  globalThis.IronAtlas = {saveView: () => ({camera: 1}), restoreView: v => (calls.push(v), true)};
  const nav = await import('../nav-shell.js?lane60');
  assert.equal(typeof globalThis.IronShell.mountFlyout, 'function');
  assert.deepEqual(globalThis.IronShell.saveView(), {camera: 1});
  assert.equal(globalThis.IronShell.restoreView({camera: 1}), true); assert.deepEqual(calls, [{camera: 1}]);
  assert.equal(globalThis.IronShell.restoreView(null), false); assert.equal(calls.length, 1);
  delete globalThis.IronAtlas;
  assert.equal(nav.saveView(), null); assert.equal(nav.restoreView({x: 1}), false);
  assert.equal(nav.mountFlyout(null), null); // no DOM here: refuses rather than throwing
  delete globalThis.window; delete globalThis.localStorage; delete globalThis.IronShell; delete globalThis.IronNav;
});

test('cache keys move together and the flyout anchors are documented', () => {
  const html = read('mobile.html'), ui = read('integration-ui.js'), nav = read('nav-shell.js');
  assert.match(html, /\/nav-shell\.js\?v=10/); assert.match(html, /\/integration-ui\.js\?v=0\.40\.102/); assert.match(ui, /\/atlas-client\.js\?v=0\.40\.78/);
  assert.match(nav, /'dock'[\s\S]*'sheet'/); assert.match(nav, /56vh/); assert.match(nav, /LEFT of the card/);
});

test('real Chrome: identity, camera/selection/route restore, polling, flag off (SHELL_HOOK_CHROME=1)', {timeout: 600000, skip: process.env.SHELL_HOOK_CHROME !== '1'}, () => {
  for (const flag of ['on', 'off']) {
    const out = mkdtempSync(join(tmpdir(), 'iron-shell60-out-'));
    try {
      const r = spawnSync(process.execPath, ['scripts/shell-hook-shots.mjs', '--out', out, '--flag', flag, '--assert'], {encoding: 'utf8', timeout: 560000});
      assert.equal(r.status, 0, flag + ': ' + (r.stdout + r.stderr).slice(-1500));
    } finally { rmSync(out, {recursive: true, force: true}); }
  }
});
