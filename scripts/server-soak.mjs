// Local server soak: a real server.js process on an isolated, freshly seeded world in a temp directory, advanced many
// days through the QA clock (ALPHA_QA_CLOCK=yes, RUN_CLOCK=no — never the live world or the production clock).
// Watches server RSS/heap growth, per-day tick time, save size, HTTP errors and server stderr errors, while two
// invited players keep reading their state between advances (the save/restart path is exercised at the end).
//   HEAVY_LABEL="soak" zsh scripts/heavy.sh node scripts/server-soak.mjs [days=365] [npcs=3000] [out.json]
import {spawn} from 'node:child_process';
import {mkdtemp, rm, stat, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import net from 'node:net';
import {once} from 'node:events';

const days = Number(process.argv[2] ?? 365), npcs = Number(process.argv[3] ?? 3000), outFile = process.argv[4] ?? null;
if (!Number.isSafeInteger(days) || days < 1 || days > 3650) throw Error('days must be 1-3650');
const dir = await mkdtemp(join(tmpdir(), 'iron-soak-')), worldFile = join(dir, 'world.json');
const operator = 'soak-operator-' + Math.random().toString(36).slice(2) + '-0123456789abcdef';
const listener = net.createServer(); listener.listen(0, '127.0.0.1'); await once(listener, 'listening');
const port = listener.address().port; await new Promise(r => listener.close(r));
const base = 'http://127.0.0.1:' + port;
let child, stderr = '', errorLines = [];
const rss = pid => { try { return Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)]).toString().trim()) * 1024; } catch { return null; } };
const mb = b => b == null ? null : Math.round(b / 1048576 * 10) / 10;
async function call(path, body, token) {
  const res = await fetch(base + path, {method: body === undefined ? 'GET' : 'POST', headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})}, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
  const text = await res.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return {status: res.status, data, bytes: text.length};
}
async function start() {
  stderr = '';
  child = spawn(process.execPath, ['server.js'], {cwd: new URL('..', import.meta.url).pathname, env: {...process.env, PORT: String(port), HOST: '127.0.0.1', WORLD_SECRET: 'soak-world-secret-0123456789', OPERATOR_SECRET: operator, WORLD_FILE: worldFile, WORLD_DB: '', WORLD_BACKUP_DIR: join(dir, 'backups'), NPC_COUNT: String(npcs), RUN_CLOCK: 'no', ALPHA_QA_CLOCK: 'yes', ALPHA_INVITE_ONLY: 'yes', NOTIFY_PUSH: 'off', RAILWAY_ENVIRONMENT: '', RAILWAY_ENVIRONMENT_NAME: '', RAILWAY_SERVICE_ID: '', RAILWAY_VOLUME_MOUNT_PATH: '', MERLIN_ART_ROOT: ''}, stdio: ['ignore', 'ignore', 'pipe']});
  child.stderr.on('data', c => { const s = String(c); stderr = (stderr + s).slice(-20000); for (const l of s.split('\n')) if (/error|exception|uncaught|failed|TypeError|RangeError/i.test(l)) errorLines.push(l.slice(0, 300)); });
  for (let i = 0; i < 600; i++) { try { const r = await fetch(base + '/health'); if (r.status < 500) return; } catch {} if (child.exitCode !== null) throw Error('server exited: ' + stderr.slice(-2000)); await new Promise(r => setTimeout(r, 250)); }
  throw Error('server did not start: ' + stderr.slice(-2000));
}
async function stop() { if (child && child.exitCode === null) { const e = once(child, 'exit'); child.kill('SIGTERM'); await e; } child = null; }

const report = {days, npcs, startedAt: new Date().toISOString(), samples: [], httpErrors: [], errors: []};
const t0 = Date.now();
try {
  await start();
  report.bootMs = Date.now() - t0; report.bootRss = mb(rss(child.pid));
  const players = [];
  for (const [i, name] of ['Soak One', 'Soak Two'].entries()) {
    const inv = await call('/operator/alpha/invite', {}, operator);
    if (inv.status !== 200) throw Error('invite failed ' + JSON.stringify(inv.data));
    const j = await call('/join', {name, alphaInvite: inv.data.invite, homeland: 'region-' + i});
    if (j.status !== 200) throw Error('join failed ' + JSON.stringify(j.data));
    players.push(j.data);
  }
  let done = 0;
  while (done < days) {
    const step = Math.min(30, days - done), t = Date.now();
    const adv = await call('/operator/alpha/advance', {days: step}, operator);
    const ms = Date.now() - t;
    if (adv.status !== 200) { report.httpErrors.push({at: done, route: 'advance', status: adv.status, data: adv.data}); break; }
    done += step;
    const reads = [];
    for (const p of players) for (const route of ['/state', '/notify']) {
      const r = await call(route, undefined, p.token); reads.push(r.bytes);
      if (r.status !== 200) report.httpErrors.push({at: done, route, status: r.status, data: typeof r.data === 'string' ? r.data.slice(0, 200) : r.data});
    }
    const diag = await call('/operator/alpha/diagnostics', undefined, operator);
    const size = (await stat(worldFile)).size;
    const s = {day: adv.data.day, advanced: done, stepMs: ms, msPerDay: Math.round(ms / step), rssMb: mb(rss(child.pid)), saveMb: mb(size), stateKb: Math.round(reads[0] / 1024), diagStatus: diag.status};
    report.samples.push(s); console.error(JSON.stringify(s));
  }
  // Restart on the saved world: the save must load and players must still resolve.
  const beforeDay = report.samples.at(-1)?.day; await stop(); const tr = Date.now(); await start();
  report.restartMs = Date.now() - tr; report.restartRss = mb(rss(child.pid));
  const after = await call('/state', undefined, players[0].token);
  const rec = after.status === 200 ? after : await call('/recover', {key: players[0].recoveryKey});
  report.restart = {status: after.status, recoverStatus: rec.status, dayAfter: (await call('/operator/alpha/diagnostics', undefined, operator)).data?.clock?.day, dayBefore: beforeDay};
} catch (e) { report.fatal = String(e.stack ?? e); }
finally {
  await stop(); report.errors = errorLines.slice(0, 50); report.errorCount = errorLines.length; report.stderrTail = stderr.slice(-1500);
  const s = report.samples, first = s[0], last = s.at(-1);
  if (first && last) report.summary = {
    daysAdvanced: last.advanced, finalDay: last.day, totalMs: Date.now() - t0,
    msPerDay: {first: first.msPerDay, last: last.msPerDay, max: Math.max(...s.map(x => x.msPerDay)), mean: Math.round(s.reduce((n, x) => n + x.msPerDay, 0) / s.length)},
    rssMb: {boot: report.bootRss, first: first.rssMb, last: last.rssMb, max: Math.max(...s.map(x => x.rssMb ?? 0)), afterRestart: report.restartRss},
    saveMb: {first: first.saveMb, last: last.saveMb}, stateKb: {first: first.stateKb, last: last.stateKb},
  };
  report.passed = !report.fatal && report.httpErrors.length === 0 && report.errorCount === 0 && report.restart?.status === 200 && (report.summary?.daysAdvanced === days);
  await rm(dir, {recursive: true, force: true});
  const out = JSON.stringify(report, null, 1);
  if (outFile) await writeFile(outFile, out);
  console.log(JSON.stringify({passed: report.passed, summary: report.summary, restart: report.restart, httpErrors: report.httpErrors.slice(0, 5), errorCount: report.errorCount, fatal: report.fatal}));
  process.exitCode = report.passed ? 0 : 1;
}
