#!/usr/bin/env node
// Turns Rowan's QA defect records (scripts/rowan-qa.mjs) into GitHub issues, de-duplicated by fingerprint.
//
//   node scripts/rowan-report-issue.mjs --defects QA_OUT_DIR [--out DRAFT_DIR]                  (default: dry run)
//   GITHUB_TOKEN=... node scripts/rowan-report-issue.mjs --defects QA_OUT_DIR --repo owner/name --post
//
// Dry run (the default) writes one Markdown draft per distinct fingerprint to --out (default QA_OUT_DIR/issue-drafts)
// and a summary.json. Posting needs BOTH a GITHUB_TOKEN in the environment (a fine-grained token limited to
// Issues: read and write on this one repository, which Nicholas creates; never a personal token from a developer
// machine) AND the explicit --post flag. Existing issues are found by the hidden marker
// `rowan-fingerprint: <fp>` in issues labelled rowan-qa: an open match gets a "seen again" comment instead of a
// duplicate; a closed match gets a regression comment and is left for a human to reopen.
// Everything posted is redacted first: tokens, keys, invites, secrets, e-mail addresses, IPs, local paths and the
// isolated server's address. Screenshots are never uploaded; the issue names the file in the QA artefacts.
import {readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {join, basename} from 'node:path';
import {pathToFileURL} from 'node:url';

export const LABELS = Object.freeze({visual: ['rowan-qa', 'visual'], gameplay: ['rowan-qa', 'gameplay'], console: ['rowan-qa', 'gameplay', 'console-error']});
const MARK = 'rowan-fingerprint: ';

// Redaction: applied to every string that leaves the machine.
export function redact(text, env = process.env) {
  let s = String(text ?? '');
  for (const [k, v] of Object.entries(env)) if (/SECRET|TOKEN|PASSWORD|PRIVATE|_KEY$|^KEY|INVITE/i.test(k) && typeof v === 'string' && v.length >= 8) s = s.split(v).join('[redacted:' + k + ']');
  return s
    .replace(/\brwa_[A-Za-z0-9]{16,}/g, '[redacted:agent-token]')
    .replace(/\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, '[redacted:github-token]')
    .replace(/\b(sk|rk|pk|whsec)_(live|test)_[A-Za-z0-9]{8,}/g, '[redacted:billing-key]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/\b[a-f0-9]{32,}\b/gi, '[redacted:hex]')                    // session tokens, recovery keys, invites, digests
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted:email]')
    .replace(/https?:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+/g, '<isolated-server>')
    .replace(/\b(\d{1,3}\.){3}\d{1,3}\b/g, '[redacted:ip]')
    .replace(/\/(Users|home)\/[^/\s"']+/g, '~')
    .replace(/([?&](token|key|secret|invite|code)=)[^&\s"']+/gi, '$1[redacted]');
}
// Other players' data never belongs in a defect: drop fields that could hold it.
const DROP = new Set(['recoveryKey', 'token', 'invite', 'alphaInvite', 'cookies', 'storage', 'headers', 'players', 'accounts']);
export function scrub(value, env) {
  if (typeof value === 'string') return redact(value, env);
  if (Array.isArray(value)) return value.map(v => scrub(v, env));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([k]) => !DROP.has(k)).map(([k, v]) => [k, scrub(v, env)]));
  return value;
}

export function draftIssue(d, env = process.env) {
  const x = scrub(d, env);
  const title = ('[Rowan QA] ' + x.title).slice(0, 180);
  const body = [
    `**Found by:** Rowan's automated QA worker (${x.target ?? 'isolated'} server, never the live world)`,
    `**Build:** ${x.build?.version ?? 'unknown'} (${x.build?.commit ?? 'unknown commit'})`,
    `**Viewport:** ${x.viewport ?? 'n/a'}`, `**Category:** ${x.category}`, '',
    '### Steps to reproduce', ...(x.steps ?? []).map((s, i) => `${i + 1}. ${s}`), '',
    '### Expected', String(x.expected ?? ''), '', '### Actual', '```', String(x.actual ?? '').slice(0, 1500), '```', '',
    ...(x.consoleErrors?.length ? ['### Console errors', '```', ...x.consoleErrors.map(e => `[${e.step}] ${e.text}`).slice(0, 10), '```', ''] : []),
    x.screenshot ? `Screenshot: \`${basename(x.screenshot)}\` in the QA run's artefacts (not uploaded).` : '',
    '', `<!-- ${MARK}${x.fingerprint} -->`
  ].join('\n');
  return {fingerprint: x.fingerprint, title, body, labels: LABELS[x.category] ?? ['rowan-qa']};
}
export function dedupe(defects) {
  const seen = new Map();
  for (const d of defects) { if (!/^[a-f0-9]{8,64}$/.test(d?.fingerprint ?? '')) continue; if (!seen.has(d.fingerprint)) seen.set(d.fingerprint, {...d, occurrences: 1}); else seen.get(d.fingerprint).occurrences++; }
  return [...seen.values()];
}
export function loadDefects(dir) {
  const p = existsSync(join(dir, 'defects')) ? join(dir, 'defects') : dir;
  return readdirSync(p).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(join(p, f), 'utf8')));
}

async function gh(token, method, path, body) {
  const res = await fetch('https://api.github.com' + path, {method, headers: {Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'iron-oath-rowan-qa'}, ...(body ? {body: JSON.stringify(body)} : {})});
  if (!res.ok) throw Error('GitHub ' + method + ' ' + path + ' -> HTTP ' + res.status);
  return res.status === 204 ? null : res.json();
}
export async function existingIssues(token, repo) {
  const found = new Map();
  for (let page = 1; page <= 10; page++) {
    const list = await gh(token, 'GET', `/repos/${repo}/issues?labels=rowan-qa&state=all&per_page=100&page=${page}`);
    for (const i of list) { const m = (i.body ?? '').match(/rowan-fingerprint: ([a-f0-9]{8,64})/); if (m && !i.pull_request) found.set(m[1], i); }
    if (list.length < 100) break;
  }
  return found;
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
  const src = arg('defects'); if (!src) throw Error('--defects QA_OUT_DIR is required');
  const drafts = dedupe(loadDefects(src)).map(d => ({...draftIssue(d, env), occurrences: d.occurrences}));
  const post = argv.includes('--post'), token = env.GITHUB_TOKEN, repo = arg('repo', env.GITHUB_REPOSITORY);
  if (!post || !token) {
    const out = arg('out', join(src, 'issue-drafts')); mkdirSync(out, {recursive: true});
    for (const d of drafts) writeFileSync(join(out, d.fingerprint + '.md'), `# ${d.title}\n\nLabels: ${d.labels.join(', ')}\n\n${d.body}\n`);
    writeFileSync(join(out, 'summary.json'), JSON.stringify(drafts.map(({body, ...d}) => d), null, 2));
    console.log(`rowan-report-issue: dry run, ${drafts.length} draft(s) in ${out}` + (post && !token ? ' (no GITHUB_TOKEN: nothing posted)' : ''));
    return {dryRun: true, drafts};
  }
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo ?? '')) throw Error('--repo owner/name (or GITHUB_REPOSITORY) is required to post');
  const existing = await existingIssues(token, repo), done = [];
  for (const d of drafts) {
    const prior = existing.get(d.fingerprint);
    if (!prior) { const i = await gh(token, 'POST', `/repos/${repo}/issues`, {title: d.title, body: d.body, labels: d.labels}); done.push({fingerprint: d.fingerprint, opened: i.number}); }
    else {
      const note = prior.state === 'open' ? 'Seen again by Rowan\'s QA worker.' : 'Possible regression: seen again after this issue was closed.';
      await gh(token, 'POST', `/repos/${repo}/issues/${prior.number}/comments`, {body: redact(note + '\n\n' + d.body.split('\n').slice(0, 4).join('\n'), env)});
      done.push({fingerprint: d.fingerprint, updated: prior.number});
    }
  }
  console.log('rowan-report-issue: ' + JSON.stringify(done));
  return {dryRun: false, done};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch(e => { console.error('rowan-report-issue: ' + redact(e.message)); process.exitCode = 2; });
