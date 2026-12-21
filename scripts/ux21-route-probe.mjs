#!/usr/bin/env node
// #21 functional UX audit, server layer: every API path the clients call is checked against an isolated local server
// (temporary world file, QA clock off, no billing, no network services). For each path it records whether a route
// answers at all (dead route = 404 "not found" / 405 on the method the client uses), whether a bad request is refused
// with a reason (the reason players would see), and whether an anonymous request is refused (authorization holds).
//   node scripts/ux21-route-probe.mjs [--out FILE]
import {spawn} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

const root = new URL('..', import.meta.url).pathname;
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const CLIENTS = ['mobile.html', 'integration-ui.js', 'nav-shell.js', 'travel-ui.js', 'military-ui.js', 'settlement-client.js', 'atlas-client.js', 'atlas-live.js', 'inspect-ui.js', 'library-ui.js', 'wardrobe-ui.js', 'cinematic-ui.js', 'notify-ui.js', 'tactical-ui.js', 'account-ui.js', 'ui-kit.js'];
// Calls that would end the session or touch account security are probed for existence only, unauthenticated.
const SESSION = /^\/(logout|account\/|join|notify\/(subscribe|unsubscribe|test))/;

export function clientCalls(rootDir = root) {
  const calls = new Map();
  for (const f of CLIENTS) {
    let src; try { src = readFileSync(join(rootDir, f), 'utf8'); } catch { continue; }
    for (const m of src.matchAll(/api\('(\/[a-zA-Z0-9_/-]+)'(\s*,)?/g)) {
      const k = m[1], c = calls.get(k) ?? {path: k, files: new Set(), post: false, get: false};
      c.files.add(f); if (m[2]) c.post = true; else c.get = true; calls.set(k, c);
    }
  }
  return [...calls.values()].map(c => ({...c, files: [...c.files]})).sort((a, b) => a.path.localeCompare(b.path));
}

async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }

if (import.meta.url === 'file://' + process.argv[1]) {
  const dir = mkdtempSync(join(tmpdir(), 'iron-ux21-world-')), port = await freePort(), base = 'http://127.0.0.1:' + port;
  const server = spawn(process.execPath, ['server.js'], {cwd: root, stdio: ['ignore', 'ignore', 'pipe'], env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'ux21-world-secret-0123456789abcdef', OPERATOR_SECRET: 'ux21-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef', ALPHA_QA_CLOCK: 'yes', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no'}});
  let err = ''; server.stderr.on('data', c => { err = (err + c).slice(-3000); });
  try {
    for (let i = 0; i < 300; i++) { try { if ((await fetch(base)).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    const j = await (await fetch(base + '/join', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'Route Probe', dynasty: 'Thornvale', homeland: 'region-1', lifeStage: 'adult', portrait: 0})})).json();
    const token = j.token; if (!token) throw Error('join failed: ' + JSON.stringify(j).slice(0, 200));
    const rows = [];
    for (const c of clientCalls()) {
      const method = c.post ? 'POST' : 'GET', body = c.post ? '{}' : undefined;
      const anon = await fetch(base + c.path, {method, headers: {'Content-Type': 'application/json'}, body});
      let authed = null, reason = '';
      if (!SESSION.test(c.path)) {
        const r = await fetch(base + c.path, {method, headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token}, body});
        authed = r.status; reason = String((await r.json().catch(() => ({}))).error ?? '').slice(0, 120);
      }
      const dead = authed === 404 && /^not found$/i.test(reason) || authed === 405;
      rows.push({...c, method, anon: anon.status, authed, reason, dead});
      await new Promise(r => setTimeout(r, 1100)); // the server allows 60 requests a minute per IP
    }
    const out = arg('out', join(tmpdir(), 'ux21-routes.json'));
    writeFileSync(out, JSON.stringify(rows, null, 2));
    const dead = rows.filter(r => r.dead), open = rows.filter(r => r.anon < 400 && !/^\/(state|map|atlas|soundtrack|account\/login|join|notify$)/.test(r.path));
    console.log('paths', rows.length, 'dead', dead.length, dead.map(r => r.path + ' ' + r.method + ' ' + r.authed).join(', '));
    console.log('answered anonymously', open.length, open.map(r => r.path + ' ' + r.anon).join(', '));
    console.log('report', out);
  } finally { server.kill(); rmSync(dir, {recursive: true, force: true}); if (err.trim()) console.log('stderr tail:', err.slice(-500)); }
}
