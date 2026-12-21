// Render-job preflight (Rowan 7906410130): a job whose output is already held is refused before any spend.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, writeFileSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const PRE = new URL('../tools/blender/remote/preflight.py', import.meta.url).pathname;
const run = (dir, args, walls, env = {}) => {
  const job = join(dir, 'JOB.json'); writeFileSync(job, JSON.stringify({id: 'j', args}));
  try { const out = execFileSync('python3', ['-I', PRE, join(dir, 'manifest.json'), join(dir, 'renders'), job, ...(walls ? [walls] : [])], {env: {...process.env, ...env}}).toString(); return {rc: 0, out, job: JSON.parse(readFileSync(job))}; }
  catch (e) { return {rc: e.status, out: e.stdout.toString(), job: JSON.parse(readFileSync(job))}; }
};
const wall = (v, fp) => ({key: `baked:Westmark:wallrun:${v}:summer`, style: 'Westmark', kind: 'wallrun', variant: v, season: 'summer', footprint: fp});
function fixture() {
  const d = mkdtempSync(join(tmpdir(), 'preflight-'));
  mkdirSync(join(d, 'renders'));
  writeFileSync(join(d, 'manifest.json'), JSON.stringify({sprites: [wall(0, [3.043, .8]), wall(1, [.8, 3.067]), {kind: 'walltower', style: 'Westmark', season: 'summer', footprint: [2.4, 2.4]}]}));
  writeFileSync(join(d, 'walls.json'), JSON.stringify({wallRuns: [{rel: [3.043, 0]}, {rel: [0, 3.067]}]}));
  return d;
}

test('preflight refuses a job whose sprites and wall footprints are already merged', () => {
  const d = fixture(), r = run(d, ['--walls', 'walls.json', '--only', 'wallrun,walltower', '--seasons', 'summer'], join(d, 'walls.json'));
  assert.equal(r.rc, 4); assert.match(r.out, /refused, equivalent output already held: merged manifest/);
  assert.match(r.job.inputSha256['walls.json'], /^[0-9a-f]{64}$/); assert.match(r.job.coverage, /^[0-9a-f]{64}$/);
});

test('preflight lets new output through: another season, a changed wall layout, a light set not held, a full bake', () => {
  const d = fixture();
  assert.equal(run(d, ['--only', 'wallrun', '--seasons', 'winter']).rc, 0);
  writeFileSync(join(d, 'walls2.json'), JSON.stringify({wallRuns: [{rel: [4, 0]}, {rel: [0, 3.067]}]}));
  assert.equal(run(d, ['--walls', 'walls.json', '--only', 'wallrun', '--seasons', 'summer'], join(d, 'walls2.json')).rc, 0);
  assert.equal(run(d, ['--only', 'wallrun', '--seasons', 'summer', '--light', 'day,night']).rc, 0);
  assert.equal(run(d, ['--samples', '48']).rc, 0);
});

test('preflight finds output in an earlier finished synced job, and a recorded reason allows a deliberate re-render', () => {
  const d = fixture(), job = join(d, 'renders', 'westmark-x', 'files');
  mkdirSync(job, {recursive: true});
  writeFileSync(join(job, 'manifest.json'), JSON.stringify({sprites: [{kind: 'chapel', style: 'Westmark', season: 'spring'}]}));
  writeFileSync(join(d, 'renders', 'westmark-x', 'status.json'), JSON.stringify({state: 'done'}));
  const r = run(d, ['--only', 'Westmark:chapel', '--seasons', 'spring']);
  assert.equal(r.rc, 4); assert.match(r.out, /job westmark-x/);
  const ok = run(d, ['--only', 'Westmark:chapel', '--seasons', 'spring'], null, {IRON_OATH_RERENDER_REASON: 'new stone material'});
  assert.equal(ok.rc, 0); assert.equal(ok.job.rerenderReason, 'new stone material');
});

test('the submitter runs the preflight before signing or reserving', () => {
  const s = readFileSync(new URL('../tools/blender/remote/submit-job.sh', import.meta.url), 'utf8');
  const pre = s.indexOf('preflight.py'), sign = s.indexOf('ssh-keygen -q -Y sign'), reserve = s.indexOf('pilot_ledger.py reserve');
  assert.ok(pre > 0 && pre < sign && pre < reserve);
});
