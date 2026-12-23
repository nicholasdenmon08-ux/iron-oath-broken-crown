#!/usr/bin/env node
// Gives one player character their one-time provision of gold and food, after showing the plan and asking. Run it in Terminal, never in a chat:
//   node scripts/operator-provision.mjs --base https://<alpha host> --character mccray --gold 100 --food 100 --reason "…" --approval "…"
// The operator secret is asked for and stays hidden. --check shows the plan and changes nothing.
import {createInterface} from 'node:readline';
import {execSync} from 'node:child_process';

const arg = k => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : undefined; }, only = process.argv.includes('--check');
const base = (arg('base') ?? '').replace(/\/+$/, '');
if (!/^https:\/\//.test(base) && !/^http:\/\/(127\.0\.0\.1|localhost)(:|$)/.test(base)) { console.error('Pass --base https://<alpha host>'); process.exit(2); }
const body = {character: arg('character'), gold: Number(arg('gold') ?? 0), food: Number(arg('food') ?? 0), reason: arg('reason'), approval: arg('approval')};
const rl = createInterface({input: process.stdin}), lines = rl[Symbol.asyncIterator]();
const ask = async (q, hide) => { process.stdout.write(q); const tty = hide && process.stdin.isTTY; if (tty) execSync('stty -echo', {stdio: 'inherit'}); try { return ((await lines.next()).value ?? '').trim(); } finally { if (tty) execSync('stty echo', {stdio: 'inherit'}); if (hide) console.log(); } };
const end = (m, code) => { console.log(m); rl.close(); process.exit(code); };
const secret = await ask('Operator secret (stays hidden): ', true); if (!secret) end('No secret entered. Nothing was changed.', 1);
const call = async (path, b) => { const r = await fetch(base + path, {method: b ? 'POST' : 'GET', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + secret}, body: b ? JSON.stringify(b) : undefined}), d = await r.json().catch(() => ({})); if (!r.ok) end('Stopped: ' + (d.error ?? r.status) + '. Nothing was moved.', 1); return d; };
const plan = await call('/operator/alpha/provision-check', body), was = plan.before, will = plan.after;
console.log(`\n${plan.name}\n  gold: ${was.gold} now, ${will.gold} after\n  food: ${was.food} now, ${will.food} after\n  A full backup is written first. Each character can have this once. Nothing else changes.`);
if (only) end('\nCheck only. Nothing was changed.', 0);
if (!/^y(es)?$/i.test(await ask('\nGive this to ' + plan.name + ' now? [y/N] '))) end('Nothing was changed.', 1);
const done = await call('/operator/alpha/provision', {...body, confirm: 'PROVISION ' + plan.character}), log = await call('/operator/alpha/provisions'), row = log.find(r => r.character === plan.character);
end(done.given && row ? `\nDone. ${plan.name} went from ${row.before.gold} to ${row.after.gold} gold and from ${row.before.food} to ${row.after.food} food. Backup: ${row.backup}` : '\nThe provision was sent but could not be confirmed. Do not repeat it; ask Clive.', done.given && row ? 0 : 1);
