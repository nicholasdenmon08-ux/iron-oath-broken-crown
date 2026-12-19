// Starts server.js on a free loopback port with a temporary world file; never touches real saves.
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

export const OPERATOR = 'test-operator-secret-123456789-abcdef';
export async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }
export async function startServer(env = {}, {dir: reuse} = {}) {
  const dir = reuse ?? await mkdtemp(join(tmpdir(), 'iron-isolated-')), port = await freePort(), base = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server.js'], {env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'test-world-secret-123456789', WORLD_FILE: join(dir, 'world.json'), WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: 'no', ALPHA_INVITE_ONLY: 'no', ...env}, stdio: ['ignore', 'ignore', 'pipe']});
  let stderr = ''; child.stderr.on('data', c => { stderr = (stderr + c).slice(-4000); });
  for (let i = 0; i < 300; i++) { if (child.exitCode !== null) throw Error('server exited: ' + stderr); try { if ((await fetch(base)).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  const call = async (path, {token, body, method} = {}) => {
    const r = await fetch(base + path, {method: method ?? (body ? 'POST' : 'GET'), headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})}, body: body ? JSON.stringify(body) : undefined});
    const data = await r.json().catch(() => null);
    return {status: r.status, data};
  };
  return {base, dir, call,
    async join(name = 'Journey Tester', homeland = 'region-1') { const r = await call('/join', {body: {name, homeland}}); if (!r.data?.token) throw Error('join failed: ' + JSON.stringify(r.data)); return r.data.token; },
    async stop({keep = false} = {}) { if (child.exitCode === null) { const e = once(child, 'exit'); child.kill(); await e; } if (!keep) await rm(dir, {recursive: true, force: true}); }};
}
