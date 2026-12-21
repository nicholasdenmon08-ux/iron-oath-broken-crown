#!/usr/bin/env python3
"""Narrow ComfyUI reference-generation job type for the signed render inbox (mailbox #14, 7901196217).

Installed ON THE POD by Rowan next to pod-render-runner.sh (e.g. /workspace/render-jobs/pod_comfy.py). The runner
always calls the INSTALLED copy, never one shipped inside a job, so a job cannot loosen these rules.
The Mac runs the same file from the repo to refuse bad workflows before upload.

  pod_comfy.py validate <workflow.json>                 exit 0 valid, 2 refused (reason on stderr)
  pod_comfy.py run <job-dir> <dst-dir>                  validate, wait for a bounded queue, POST to the LOCAL ComfyUI,
                                                        wait for completion, copy outputs + SHA256SUMS into <dst-dir>/files
What a workflow may contain (anything else is refused):
  - only the node types in ALLOWED_NODES, at most 12 nodes, links only between those nodes;
  - CheckpointLoaderSimple with a checkpoint in APPROVED_CHECKPOINTS (Merlin's approved Apache-2.0 Flux schnell);
  - latent size <= 1536 px a side, multiple of 8; batch <= 4; steps <= 8; denoise 1.0;
  - exactly one SaveImage whose prefix is merlin/hyper3d_refs/<name> or merlin/refs/<name> (lowercase, digits, _);
  - prompt text <= 2000 characters.
No shell, no custom nodes, no file paths, no model downloads, no network other than 127.0.0.1 ComfyUI.
"""
import json, os, re, shutil, hashlib, sys, time, urllib.request, glob

ALLOWED_NODES = {'CheckpointLoaderSimple', 'CLIPTextEncode', 'EmptySD3LatentImage', 'EmptyLatentImage',
                 'KSampler', 'VAEDecode', 'SaveImage'}
APPROVED_CHECKPOINTS = {'flux1-schnell-fp8.safetensors'}
PREFIX = re.compile(r'^merlin/(hyper3d_refs|refs)/[a-z0-9_]{1,48}$')
COMFY = os.environ.get('COMFY_URL', 'http://127.0.0.1:8188')
COMFY_OUT = os.environ.get('COMFY_OUTPUT', '/workspace/runpod-slim/ComfyUI/output')
MAX_PENDING = int(os.environ.get('COMFY_MAX_PENDING', 4))      # bounded queue: never pile onto Merlin's work
TIMEOUT_S = int(os.environ.get('COMFY_JOB_TIMEOUT', 600))


class Refused(Exception):
    pass


def _num(v, name, lo, hi, integer=True):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or (integer and int(v) != v) or not lo <= v <= hi:
        raise Refused(f'{name}={v!r} outside {lo}..{hi}')
    return v


def validate(wf):
    if not isinstance(wf, dict) or not 1 <= len(wf) <= 12:
        raise Refused('workflow must be an object of 1..12 nodes')
    saves = 0
    for nid, node in wf.items():
        if not re.fullmatch(r'[0-9]{1,3}', str(nid)) or not isinstance(node, dict) or set(node) - {'class_type', 'inputs', '_meta'}:
            raise Refused(f'node {nid!r}: bad shape')
        ct, ins = node.get('class_type'), node.get('inputs')
        if ct not in ALLOWED_NODES or not isinstance(ins, dict):
            raise Refused(f'node {nid}: type {ct!r} not allowed')
        for k, v in ins.items():
            if isinstance(v, list):  # a link: [node_id, output_index]
                if len(v) != 2 or str(v[0]) not in wf or not isinstance(v[1], int) or not 0 <= v[1] <= 2:
                    raise Refused(f'node {nid}.{k}: bad link {v!r}')
            elif isinstance(v, str):
                if len(v) > 2000:
                    raise Refused(f'node {nid}.{k}: text too long')
            elif not isinstance(v, (int, float, bool)) and v is not None:
                raise Refused(f'node {nid}.{k}: bad value')
        if ct == 'CheckpointLoaderSimple':
            if ins.get('ckpt_name') not in APPROVED_CHECKPOINTS or set(ins) != {'ckpt_name'}:
                raise Refused(f'node {nid}: checkpoint {ins.get("ckpt_name")!r} not approved')
        elif ct in ('EmptySD3LatentImage', 'EmptyLatentImage'):
            for d in ('width', 'height'):
                _num(ins.get(d), d, 64, 1536)
                if ins[d] % 8:
                    raise Refused(f'{d} must be a multiple of 8')
            _num(ins.get('batch_size', 1), 'batch_size', 1, 4)
        elif ct == 'KSampler':
            _num(ins.get('steps'), 'steps', 1, 8)
            _num(ins.get('cfg'), 'cfg', 0, 10, integer=False)
            _num(ins.get('denoise', 1.0), 'denoise', 1.0, 1.0, integer=False)
            _num(ins.get('seed', 0), 'seed', 0, 2**53)
        elif ct == 'SaveImage':
            saves += 1
            if not isinstance(ins.get('filename_prefix'), str) or not PREFIX.fullmatch(ins['filename_prefix']):
                raise Refused(f'node {nid}: output prefix {ins.get("filename_prefix")!r} not allowed')
    if saves != 1:
        raise Refused('exactly one SaveImage node is required')
    return wf


def _get(path):
    with urllib.request.urlopen(COMFY + path, timeout=20) as r:
        return json.load(r)


def run(job_dir, dst):
    wf = validate(json.load(open(os.path.join(job_dir, 'workflow.json'))))
    prefix = next(n['inputs']['filename_prefix'] for n in wf.values() if n['class_type'] == 'SaveImage')
    while True:  # bounded queue: wait (never cancel anything) while ComfyUI is busy with more than MAX_PENDING items
        q = _get('/queue')
        if len(q.get('queue_pending', [])) + len(q.get('queue_running', [])) <= MAX_PENDING:
            break
        time.sleep(15)
    before = set(glob.glob(os.path.join(COMFY_OUT, prefix + '*')))
    req = urllib.request.Request(COMFY + '/prompt', data=json.dumps({'prompt': wf, 'client_id': 'iron-oath-render-jobs'}).encode(),
                                 headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=20) as r:
        pid = json.load(r)['prompt_id']
    t0 = time.time()
    while time.time() - t0 < TIMEOUT_S:
        h = _get('/history/' + pid).get(pid)
        if h and h.get('status', {}).get('completed'):
            break
        if h and h.get('status', {}).get('status_str') == 'error':
            raise RuntimeError('comfyui reported an error')
        time.sleep(3)
    else:
        raise RuntimeError(f'timed out after {TIMEOUT_S}s (left queued in ComfyUI, not cancelled)')
    new = sorted(set(glob.glob(os.path.join(COMFY_OUT, prefix + '*'))) - before)
    os.makedirs(os.path.join(dst, 'files'), exist_ok=True)
    sums = []
    for f in new:
        shutil.copy2(f, os.path.join(dst, 'files'))
        sums.append(f'{hashlib.sha256(open(f, "rb").read()).hexdigest()}  {os.path.basename(f)}')
    open(os.path.join(dst, 'SHA256SUMS'), 'w').write('\n'.join(sums) + '\n')
    json.dump({'promptId': pid, 'seconds': round(time.time() - t0, 1), 'outputs': [os.path.basename(f) for f in new]},
              open(os.path.join(dst, 'comfy.json'), 'w'), indent=1)
    return len(new)


if __name__ == '__main__':
    try:
        if sys.argv[1] == 'validate':
            validate(json.load(open(sys.argv[2])))
            print('valid')
        elif sys.argv[1] == 'run':
            print(f'{run(sys.argv[2], sys.argv[3])} files')
        else:
            raise SystemExit(__doc__)
    except Refused as e:
        print('refused:', e, file=sys.stderr)
        sys.exit(2)
