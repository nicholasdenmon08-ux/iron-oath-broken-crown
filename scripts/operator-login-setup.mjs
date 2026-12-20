#!/usr/bin/env node
// Operator-assisted sign-in recovery (docs/account-login.md). Run on your own machine:
//
//   OPERATOR_SECRET=... node scripts/operator-login-setup.mjs --base https://<alpha host> --characters delmont,mccray
//   OPERATOR_SECRET=... node scripts/operator-login-setup.mjs --base https://<alpha host> --list
//
// 1. Lists the accounts that hold the named characters (so you can confirm they are yours).
// 2. Asks the server for a ONE-TIME setup link covering those accounts and prints it.
// Open the link yourself, choose a username and password, and you are signed in to every listed character.
// The link works once and expires in 24 hours. The secret is read only from the environment and never printed.
//
// Options: --accounts id,id   name accounts directly        --relink   move accounts off another sign-in
//          --yes              skip the confirmation prompt  --list     only list accounts
import {createInterface} from 'node:readline/promises';

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : undefined; };
const flag = k => args.includes('--' + k);
const list = v => (v ?? '').split(',').map(x => x.trim()).filter(Boolean);
const secret = process.env.OPERATOR_SECRET;
const base = (opt('base') ?? process.env.ALPHA_BASE ?? '').replace(/\/+$/, '');
if (!secret) { console.error('Set OPERATOR_SECRET in the environment (it is never read from arguments or files).'); process.exit(2); }
if (!/^https?:\/\//.test(base)) { console.error('Pass --base https://<alpha host>'); process.exit(2); }
if (base.startsWith('http://') && !/^http:\/\/(127\.0\.0\.1|localhost)(:|$)/.test(base)) { console.error('Refusing to send the operator secret over plain http.'); process.exit(2); }

async function call(path, body) {
  const res = await fetch(base + path, {method: body === undefined ? 'GET' : 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + secret}, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Error(path + ': ' + res.status + ' ' + (data.error ?? ''));
  return data;
}

const characters = list(opt('characters')), accounts = list(opt('accounts'));
const roster = await call('/operator/alpha/accounts');
const wanted = new Set(characters.map(c => c.toLowerCase()));
// Show exact matches plus related names (e.g. zen-mccray, korben-mccray) so nothing is missed.
const related = a => a.characters.some(c => wanted.has(c.id) || [...wanted].some(w => c.id.includes(w) || (c.name ?? '').toLowerCase().includes(w)));
const shown = flag('list') && !characters.length && !accounts.length ? roster : roster.filter(a => accounts.includes(a.id) || related(a));
console.log('Accounts' + (flag('list') ? '' : ' matching ' + [...characters, ...accounts].join(', ')) + ':');
for (const a of shown) console.log(`  account ${a.id}${a.suspended ? ' (SUSPENDED)' : ''}${a.hasLogin ? ' (sign-in: ' + a.username + ')' : ''}\n    characters: ${a.characters.map(c => c.name + ' [' + c.id + ']').join(', ')}`);
if (flag('list')) process.exit(0);
const missing = characters.filter(c => !roster.some(a => a.characters.some(x => x.id === c)));
if (missing.length) console.log('No account holds: ' + missing.join(', ') + ' (use --accounts with the ids above if they belong to you).');
const request = {characters: characters.filter(c => !missing.includes(c)), accounts, ...(flag('relink') ? {relink: true} : {})};
if (!request.characters.length && !accounts.length) { console.error('Nothing to set up.'); process.exit(1); }

if (!flag('yes')) {
  const rl = createInterface({input: process.stdin, output: process.stdout});
  const answer = await rl.question(`Issue a one-time sign-in link for ${[...request.characters, ...accounts].join(', ')}? Existing sessions of those accounts end when it is used. [y/N] `);
  rl.close(); if (!/^y(es)?$/i.test(answer.trim())) { console.log('Cancelled.'); process.exit(0); }
}
const issued = await call('/operator/alpha/login-setup', request);
console.log('\nAccounts covered:');
for (const a of issued.accounts) console.log('  ' + a.id + ': ' + a.characters.map(c => c.name).join(', '));
console.log('\nOne-time setup link (expires ' + issued.expiresAt + '). Open it yourself; do not share it:\n\n  ' + base + issued.path + '\n');
