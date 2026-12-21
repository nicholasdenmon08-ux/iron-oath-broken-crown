// Cinematic benchmark (lane #26) fixture: a disposable local world in which an adult benchmark character walks the
// benchmark corridor, with the server's own clock scheduled so that its hour is the wanted one. Everything goes
// through the game's own routes (/join, /personal-travel, operator advance); the only direct write is the clock
// schedule (w.clock.nextTickAt) in the temporary world file. Never touches a real save, never runs on Railway.
import {spawn} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import {once} from 'node:events';

export const DAY_MS = 3600000, CASTLE = 'region-5-p0-c0-f0-fort', TOWN = 'region-5-p0-c0-f0-city';
export const LIGHTS = Object.freeze({
  golden: {id: 'golden', want: c => c === 'clear' || c === 'drought', hour: 18.55, to: TOWN},
  overcast: {id: 'overcast', want: c => c === 'fog' || c === 'rain', hour: 14.5, to: CASTLE},
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function freePort() { const l = net.createServer(); l.listen(0, '127.0.0.1'); await once(l, 'listening'); const p = l.address().port; await new Promise(r => l.close(r)); return p; }

export async function createFixture({root, host = '127.0.0.1', port: fixedPort = 0, log = () => {}} = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'iron-bench-world-')), worldFile = join(dir, 'world.json'), OPERATOR = 'bench-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef';
  let server = null, port = 0, token = null;
  const f = {dir, get base() { return 'http://' + (host === '0.0.0.0' ? '127.0.0.1' : host) + ':' + port; }, get port() { return port; }, get token() { return token; }, operator: OPERATOR, steps: []};
  const note = (k, v) => { f.steps.push({k, v}); log(k, v); return v; };
  f.start = async runClock => {
    port = fixedPort || await freePort();
    server = spawn(process.execPath, ['server.js'], {cwd: root, stdio: ['ignore', 'ignore', 'pipe'], env: {...process.env, PORT: String(port), HOST: host, WORLD_SECRET: 'bench-world-secret-0123456789abcd', OPERATOR_SECRET: OPERATOR, ALPHA_QA_CLOCK: 'yes', WORLD_FILE: worldFile, WORLD_DB: '', NPC_COUNT: '600', RUN_CLOCK: runClock ? 'yes' : 'no', ALPHA_INVITE_ONLY: 'no', IMMERSIVE_DEV: 'yes', RAILWAY_ENVIRONMENT: '', RAILWAY_ENVIRONMENT_NAME: '', RAILWAY_SERVICE_ID: ''}});
    let err = ''; server.stderr.on('data', c => { err = (err + c).slice(-3000); });
    for (let i = 0; i < 300; i++) { if (server.exitCode !== null) throw Error('server exited: ' + err); try { if ((await fetch(f.base)).ok) return; } catch {} await sleep(100); }
    throw Error('server did not start: ' + err);
  };
  f.stop = async () => { if (server && server.exitCode === null) { const e = once(server, 'exit'); server.kill(); await e; } server = null; };
  f.call = async (path, {body, as = token} = {}) => { const r = await fetch(f.base + path, {method: body ? 'POST' : 'GET', headers: {'Content-Type': 'application/json', ...(as ? {Authorization: 'Bearer ' + as} : {})}, body: body ? JSON.stringify(body) : undefined}); return {status: r.status, data: await r.json().catch(() => null)}; };
  const advance = days => f.call('/operator/alpha/advance', {as: OPERATOR, body: {days}});
  const arrive = async () => { for (let i = 0; i < 8; i++) { const ex = (await f.call('/exploration')).data; if (ex.encounter) await f.call('/road-encounter', {body: {choice: 'continue'}}); if (!ex.journey) return ex; await advance(1); } return (await f.call('/exploration')).data; };
  // join and walk to Castle Delmont (stopped clock)
  f.setup = async () => {
    await f.start(false);
    const j = await f.call('/join', {as: null, body: {name: 'Bench Walker', homeland: 'region-5'}}); token = j.data?.token; if (!token) throw Error('join failed ' + JSON.stringify(j.data));
    note('travel', (await f.call('/personal-travel', {body: {destination: CASTLE}})).status); note('at-castle', (await arrive()).location);
  };
  // wait for the weather the light needs, set out on the corridor, and run the clock at the wanted hour
  f.prepare = async light => {
    await f.stop(); await f.start(false);
    for (let d = 0; d < 30; d++) { const c = (await f.call('/state')).data.region.weather.condition; if (light.want(c)) { note('weather', {light: light.id, condition: c, waitedDays: d}); break; } await advance(1); }
    note('set-out', (await f.call('/personal-travel', {body: {destination: light.to}})).status);
  };
  f.clockAt = async hour => {
    await f.stop();
    const w = JSON.parse(readFileSync(worldFile, 'utf8')); w.clock = {...(w.clock ?? {}), nextTickAt: Date.now() + (1 - hour / 24) * DAY_MS}; writeFileSync(worldFile, JSON.stringify(w));
    await f.start(true);
  };
  f.finish = async () => { await f.stop(); await f.start(false); note('arrived', (await arrive()).location); };
  f.dispose = async () => { await f.stop(); rmSync(dir, {recursive: true, force: true}); };
  return f;
}
