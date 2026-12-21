// Narrow ComfyUI reference job type (mailbox #14, 7901196217): the validator must accept only the approved graph.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const V = new URL('../tools/blender/remote/pod_comfy.py', import.meta.url).pathname;
const fx = n => JSON.parse(readFileSync(new URL(`./fixtures/comfy/${n}.json`, import.meta.url)));
function check(wf) {
  const d = mkdtempSync(join(tmpdir(), 'comfy-')), f = join(d, 'w.json');
  writeFileSync(f, JSON.stringify(wf));
  const r = spawnSync('python3', ['-I', V, 'validate', f], { encoding: 'utf8' });
  rmSync(d, { recursive: true, force: true });
  return { code: r.status, err: r.stderr };
}
const mut = (fn) => { const w = fx('delmont_knight_apose'); fn(w); return w; };

test('both prepared reference workflows validate', () => {
  for (const n of ['delmont_knight_apose', 'gothic_gatehouse']) assert.equal(check(fx(n)).code, 0, n);
});

const refused = {
  'unapproved checkpoint': w => { w['1'].inputs.ckpt_name = 'some-other-model.safetensors'; },
  'checkpoint path traversal': w => { w['1'].inputs.ckpt_name = '../../../etc/passwd'; },
  'extra loader input': w => { w['1'].inputs.config = 'x'; },
  'custom node type': w => { w['7'] = { class_type: 'ExecuteShell', inputs: { cmd: 'id' } }; },
  'LoRA loader': w => { w['7'] = { class_type: 'LoraLoader', inputs: { lora_name: 'x' } }; },
  'output outside refs folder': w => { w['6'].inputs.filename_prefix = 'merlin/approved/knight'; },
  'output path traversal': w => { w['6'].inputs.filename_prefix = 'merlin/hyper3d_refs/../../x'; },
  'two SaveImage nodes': w => { w['7'] = structuredClone(w['6']); },
  'no SaveImage': w => { delete w['6']; },
  'oversized image': w => { w['3'].inputs.width = 4096; },
  'non-multiple of 8': w => { w['3'].inputs.width = 770; },
  'batch too large': w => { w['3'].inputs.batch_size = 64; },
  'too many steps': w => { w['4'].inputs.steps = 50; },
  'partial denoise (img2img)': w => { w['4'].inputs.denoise = 0.5; },
  'link to a missing node': w => { w['5'].inputs.samples = ['99', 0]; },
  'boolean as a number': w => { w['4'].inputs.steps = true; },
  'nested object value': w => { w['2'].inputs.text = { a: 1 }; },
  'huge prompt': w => { w['2'].inputs.text = 'x'.repeat(5000); },
  'too many nodes': w => { for (let i = 10; i < 30; i++) w[String(i)] = { class_type: 'VAEDecode', inputs: {} }; },
  'non-numeric node id': w => { w['../x'] = { class_type: 'VAEDecode', inputs: {} }; },
};
for (const [name, fn] of Object.entries(refused)) {
  test(`refuses: ${name}`, () => {
    const r = check(mut(fn));
    assert.equal(r.code, 2, `${name} was accepted`);
    assert.match(r.err, /^refused:/);
  });
}

test('runner calls only the installed validator and keeps the Blender allowlist', () => {
  const sh = readFileSync(new URL('../tools/blender/remote/pod-render-runner.sh', import.meta.url), 'utf8');
  assert.match(sh, /COMFYJOB=\$\{COMFYJOB:-\/workspace\/render-jobs\/pod_comfy\.py\}/);
  assert.doesNotMatch(sh, /\$WORK\/\$id\/[^"]*pod_comfy/, 'must never run a validator shipped inside the job');
  assert.match(sh, /tools\/blender\/hd\.py\|tools\/blender\/ground\.py\) ;;/);
  assert.match(sh, /status refused "type"/, 'unknown job types are refused');
  // signature and checksum are verified before the job is even unpacked
  assert.ok(sh.indexOf('ssh-keygen -Y verify') < sh.indexOf('tar -C "$WORK" -xf'));
});
