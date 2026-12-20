// Unit tests for Rowan's QA worker guard and the GitHub issue reporter (dry run only; nothing is posted).
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {targetGuard, fingerprint, VIEWPORTS} from '../scripts/rowan-qa.mjs';
import {redact, draftIssue, dedupe, main as report} from '../scripts/rowan-report-issue.mjs';

test('QA refuses production unless both the flag and the environment confirm it', () => {
  assert.deepEqual(targetGuard({}), {mode: 'isolated'});
  assert.equal(targetGuard({base: 'http://127.0.0.1:9999'}).mode, 'local');
  assert.throws(() => targetGuard({base: 'https://endearing-benevolence.up.railway.app', env: {}}), /Refusing/);
  assert.throws(() => targetGuard({base: 'https://alpha.example', allowProduction: true, env: {}}), /Refusing/);
  assert.throws(() => targetGuard({base: 'https://alpha.example', allowProduction: false, env: {ROWAN_QA_ALLOW_PRODUCTION: 'yes'}}), /Refusing/);
  assert.throws(() => targetGuard({base: 'http://alpha.example', allowProduction: true, env: {ROWAN_QA_ALLOW_PRODUCTION: 'yes'}}), /https/);
  assert.deepEqual(targetGuard({base: 'https://alpha.example/x', allowProduction: true, env: {ROWAN_QA_ALLOW_PRODUCTION: 'yes'}}), {mode: 'production', base: 'https://alpha.example', readOnly: true});
  assert.deepEqual(VIEWPORTS.desktop, {width: 1440, height: 900, isMobile: false});
  assert.deepEqual(VIEWPORTS.phone, {width: 390, height: 844, isMobile: true});
});

test('fingerprints ignore numbers, ids and addresses so repeated runs de-duplicate', () => {
  assert.equal(fingerprint('visual', 'open the atlas', 'desktop', 'realms 0 at http://127.0.0.1:5123 day 4'),
    fingerprint('visual', 'open the atlas', 'desktop', 'realms 2 at http://127.0.0.1:6000 day 19'));
  assert.notEqual(fingerprint('visual', 'open the atlas', 'desktop', 'x'), fingerprint('visual', 'open the atlas', 'phone', 'x'));
});

test('the reporter redacts secrets and private data before anything could be posted', () => {
  const env = {OPERATOR_SECRET: 'operator-secret-value-123', GITHUB_TOKEN: 'github_pat_ABCDEFGHIJKLMNOPQRSTUVWX123'};
  const dirty = `rwa_${'a'.repeat(64)} Bearer abc.def ${'f'.repeat(64)} operator-secret-value-123 github_pat_ABCDEFGHIJKLMNOPQRSTUVWX123 ghp_abcdefghijklmnopqrstuvwxyz12 sk_live_abcdefgh123 nick@example.com http://127.0.0.1:4444/x 10.0.0.12 /Users/someone/secret.txt /x?token=abc`;
  const clean = redact(dirty, env);
  for (const bad of ['a'.repeat(64), 'f'.repeat(64), 'operator-secret-value-123', 'github_pat_', 'ghp_', 'sk_live', 'nick@example.com', '127.0.0.1', '10.0.0.12', 'someone', 'token=abc', 'abc.def'])
    assert.ok(!clean.includes(bad), 'leaked ' + bad + ' in ' + clean);
  const d = draftIssue({fingerprint: '0123456789abcdef', title: 'x', category: 'visual', steps: ['join'], expected: 'e', actual: 'recovery ' + 'b'.repeat(64),
    recoveryKey: 'c'.repeat(64), accounts: [{id: 'other'}], build: {version: '0.39.7-5', commit: 'abc1234'}}, env);
  assert.ok(!d.body.includes('b'.repeat(64)) && !d.body.includes('c'.repeat(64)) && !d.body.includes('other'));
  assert.match(d.body, /rowan-fingerprint: 0123456789abcdef/);
  assert.deepEqual(d.labels, ['rowan-qa', 'visual']);
});

test('the reporter de-duplicates by fingerprint and only drafts without --post and a token', async () => {
  assert.equal(dedupe([{fingerprint: 'aaaaaaaaaaaaaaaa'}, {fingerprint: 'aaaaaaaaaaaaaaaa'}, {fingerprint: 'bbbbbbbbbbbbbbbb'}, {fingerprint: 'not hex'}]).length, 2);
  const dir = mkdtempSync(join(tmpdir(), 'rowan-report-')); mkdirSync(join(dir, 'defects'));
  const base = {title: '[desktop] open the atlas', category: 'visual', steps: ['join', 'open the atlas'], expected: 'labels', actual: '{"realms":0}', build: {version: 'v', commit: 'c'}};
  writeFileSync(join(dir, 'defects', '1.json'), JSON.stringify({...base, fingerprint: 'aaaaaaaaaaaaaaaa'}));
  writeFileSync(join(dir, 'defects', '2.json'), JSON.stringify({...base, fingerprint: 'aaaaaaaaaaaaaaaa'}));
  writeFileSync(join(dir, 'defects', '3.json'), JSON.stringify({...base, category: 'gameplay', fingerprint: 'bbbbbbbbbbbbbbbb'}));
  const realFetch = globalThis.fetch; let fetched = 0; globalThis.fetch = async () => { fetched++; throw Error('network must not be used'); };
  try {
    const r = await report(['--defects', dir, '--post'], {});
    assert.equal(r.dryRun, true, 'no token: dry run even with --post');
    const r2 = await report(['--defects', dir], {GITHUB_TOKEN: 'github_pat_' + 'x'.repeat(30)});
    assert.equal(r2.dryRun, true, 'a token without --post: still a dry run');
    assert.equal(fetched, 0);
    const files = readdirSync(join(dir, 'issue-drafts')).sort();
    assert.deepEqual(files, ['aaaaaaaaaaaaaaaa.md', 'bbbbbbbbbbbbbbbb.md', 'summary.json']);
    const summary = JSON.parse(readFileSync(join(dir, 'issue-drafts', 'summary.json'), 'utf8'));
    assert.equal(summary.find(s => s.fingerprint === 'aaaaaaaaaaaaaaaa').occurrences, 2);
  } finally { globalThis.fetch = realFetch; rmSync(dir, {recursive: true, force: true}); }
});
