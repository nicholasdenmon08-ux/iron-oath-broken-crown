#!/usr/bin/env python3
"""Render-job preflight (Rowan, mailbox #14, 7906410130): never pay for output we already hold.

Before a job is reserved or uploaded, compare what it would render (--only kinds x --seasons x --light sets, and for
curtain walls the footprints the --walls layout implies) with
  1. the merged baked manifest (assets/baked/westmark/manifest.json), and
  2. every earlier synced job's files/manifest.json under the RunPod renders folder (rendered, perhaps not merged).
If every requested sprite already exists with the same layout footprints, the job is refused (exit 4) and the
equivalent output is named. A deliberate re-render (a changed generator, new materials) needs
IRON_OATH_RERENDER_REASON, which is printed and written into JOB.json so the ledger trail shows why.

  preflight.py <repo manifest> <renders dir> <JOB.json> [walls.json]      exit 0 = go, 4 = equivalent output held
Also stamps JOB.json with inputSha256 (the walls layout) and a coverage fingerprint for future comparisons.
"""
import glob, hashlib, json, os, sys

DEFAULT_SEASONS = ['summer', 'autumn', 'winter']   # tools/blender/hd.py SEASONS_ON default
WALL_DEPTH = .8


def parse(args):
    out = {}
    for i, k in enumerate(args):
        if k.startswith('--'):
            out[k[2:]] = args[i + 1] if i + 1 < len(args) and not args[i + 1].startswith('--') else True
    return out


def wanted(args):
    a = parse(args)
    only = [s for s in str(a.get('only', '')).split(',') if s and s is not True]
    if not only:
        return None   # a full bake: always a real job
    seasons = [s for s in str(a.get('seasons', ','.join(DEFAULT_SEASONS))).split(',') if s]
    lights = [l for l in str(a.get('light', 'day')).split(',') if l]
    want = []
    for tok in only:
        style, kind = tok.split(':', 1) if ':' in tok else (None, tok)
        for s in seasons:
            want.append((style, kind, s, tuple(lights)))
    return want


def wall_footprints(walls_path):
    if not walls_path or not os.path.exists(walls_path):
        return None
    d = json.load(open(walls_path))
    fps = []
    for run in d.get('wallRuns', []):
        dx, dy = run['rel']
        fps.append(sorted([round(abs(dx) or WALL_DEPTH, 3), round(abs(dy) or WALL_DEPTH, 3)]))
    return sorted(fps)


def sprites(path):
    try:
        return json.load(open(path)).get('sprites', [])
    except (OSError, ValueError):
        return []


def covers(sprs, want, walls_fp):
    for style, kind, season, lights in want:
        hits = [x for x in sprs if x.get('kind') == kind and (style in (None, 'any') or x.get('style') == style)
                and x.get('season') in (season, 'any')]
        if not hits:
            return False
        extra = [l for l in lights if l != 'day']
        if extra and not any(all(l in (x.get('lights') or {}) for l in extra) for x in hits):
            return False
        if kind == 'wallrun' and walls_fp is not None:
            have = sorted(sorted(round(v, 3) for v in x.get('footprint', [])) for x in hits)
            if have != walls_fp:
                return False
    return True


def main():
    manifest, renders, job, *rest = sys.argv[1:]
    walls = rest[0] if rest else None
    j = json.load(open(job))
    want = wanted(j.get('args', []))
    walls_fp = wall_footprints(walls)
    if walls and os.path.exists(walls):
        j.setdefault('inputSha256', {})['walls.json'] = hashlib.sha256(open(walls, 'rb').read()).hexdigest()
    reason = os.environ.get('IRON_OATH_RERENDER_REASON', '').strip()
    if reason:
        j['rerenderReason'] = reason
    if want is not None:
        j['coverage'] = hashlib.sha256(json.dumps([want, walls_fp], sort_keys=True).encode()).hexdigest()
    json.dump(j, open(job, 'w'), indent=1)
    if want is None:
        print('preflight: full bake requested; no equivalence check'); return 0
    held = []
    if covers(sprites(manifest), want, walls_fp):
        held.append('merged manifest ' + manifest)
    for m in sorted(glob.glob(os.path.join(renders, '*', 'files', 'manifest.json'))):
        st = os.path.join(os.path.dirname(os.path.dirname(m)), 'status.json')
        try:
            if json.load(open(st)).get('state') != 'done':
                continue
        except (OSError, ValueError):
            continue
        if covers(sprites(m), want, walls_fp):
            held.append('job ' + os.path.basename(os.path.dirname(os.path.dirname(m))))
    if not held:
        print('preflight: new output (%d sprite sets not yet held)' % len(want)); return 0
    if reason:
        print('preflight: equivalent output held (%s); re-render allowed: %s' % ('; '.join(held), reason)); return 0
    shown = held[:3] + (['and %d more job(s)' % (len(held) - 3)] if len(held) > 3 else [])
    print('preflight: refused, equivalent output already held: ' + '; '.join(shown))
    print('  (a deliberate re-render needs IRON_OATH_RERENDER_REASON="why", recorded in JOB.json)')
    return 4


if __name__ == '__main__':
    sys.exit(main())
