#!/usr/bin/env node
// Moves one player character to a settlement in the kingdom they are in, after showing the plan and asking. Run it in Terminal, never in a chat:
//   node scripts/operator-relocate.mjs --base https://<alpha host> --character mccray --place region-5-p0-c0-f0-fort --reason "…" --approval "…"
// The operator secret is asked for and stays hidden. --check shows the plan and changes nothing.
import {createInterface} from 'node:readline';
import {execSync} from 'node:child_process';

const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : undefined; }, only = process.argv.includes('--check');
const base = (arg('base') ?? '').replace(/\/+$/, '');
if (!/^https:\/\//.test(base) && !/^http:\/\/(127\.0\.0\.1|localhost)(:|$)/.test(base)) { console.error('Pass --base https://<alpha host>'); process.exit(2); }
const body = {character: arg('character'), place: arg('place'), reason: arg('reason'), approval: arg('approval')};
const rl = createInterface({input: process.stdin}), lines = rl[Symbol.asyncIterator]();
const ask = async (q, hide) => { process.stdout.write(q); const tty = hide && process.stdin.isTTY; if (tty) execSync('stty -echo', {stdio: 'inherit'}); try { return ((await lines.next()).value ?? '').trim(); } finally { if (tty) execSync('stty echo', {stdio: 'inherit'}); if (hide) console.log(); } };
const end = (m, code) => { console.log(m); rl.close(); process.exit(code); };
const secret = await ask('Operator secret (stays hidden): ', true); if (!secret) end('No secret entered. Nothing was changed.', 1);
const call = async (path, b) => { const r = await fetch(base + path, {method: b ? 'POST' : 'GET', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + secret}, body: b ? JSON.stringify(b) : undefined}), d = await r.json().catch(() => ({})); if (!r.ok) end('Stopped: ' + (d.error ?? r.status) + '. Nothing was moved.', 1); return d; };
const plan = await call('/operator/alpha/relocate-check', body);
if (plan.already) end(plan.name + ' is already at ' + plan.placeName + '. Nothing to do.', 0);
console.log(`\n${plan.name}\n  from: ${plan.fromName ?? 'no settlement recorded'}\n  to:   ${plan.placeName}\n  soldiers: ${plan.soldiers}${plan.campMoves ? ', and their camp moves too' : ''}\n  A full backup is written first. Gold, goods, soldiers and relationships are not changed.`);
if (only) end('\nCheck only. Nothing was changed.', 0);
if (!/^y(es)?$/i.test(await ask('\nMove ' + plan.name + ' now? [y/N] '))) end('Nothing was changed.', 1);
const done = await call('/operator/alpha/relocate', {...body, confirm: 'RELOCATE ' + plan.character}), log = await call('/operator/alpha/relocations');
const back = log.filter(r => r.character === plan.character).at(-1);
end(back?.now === body.place && done.moved ? `\nDone. The server reads ${plan.name} back at ${plan.placeName}. Backup: ${back.backup}` : '\nThe move was sent but could not be confirmed. Do not repeat it; ask Clive.', back?.now === body.place ? 0 : 1);
