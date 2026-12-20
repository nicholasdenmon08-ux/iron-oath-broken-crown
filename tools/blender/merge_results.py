# Merge a finished render job's output (remote pod or another local run) into assets/baked/westmark.
#   python3 -I tools/blender/merge_results.py <job>/files [--dry-run]
# Verifies ../SHA256SUMS when present, then copies only the files the job's manifest lists for sprites/grounds
# that the job (re)rendered -- entries whose generator differs from the local manifest's -- and merges those
# entries. Everything else in the local manifest is kept. Refuses anything not "pending Rowan/Merlin review".
import hashlib, json, os, re, shutil, sys
HERE = os.path.dirname(os.path.abspath(__file__)); REPO = os.path.dirname(os.path.dirname(HERE))
DST = os.path.join(REPO, 'assets', 'baked', 'westmark')
APPROVAL = 'pending Rowan/Merlin review'
NAME = re.compile(r'^[a-z0-9-]+(@1x|@half|\.shadow)?\.webp$')

def main(src, dry):
    sums = os.path.join(os.path.dirname(os.path.abspath(src)), 'SHA256SUMS')
    if os.path.exists(sums):
        for line in open(sums):
            h, f = line.split(None, 1); f = f.strip().lstrip('*')
            if hashlib.sha256(open(os.path.join(src, f), 'rb').read()).hexdigest() != h: sys.exit('checksum mismatch: ' + f)
        print('SHA256SUMS verified')
    else: print('no SHA256SUMS next to', src, '(local run)')
    job = json.load(open(os.path.join(src, 'manifest.json'))); local = json.load(open(os.path.join(DST, 'manifest.json')))
    have = {s['key']: s for s in local.get('sprites', [])}
    new = [s for s in job.get('sprites', []) if json.dumps(have.get(s['key'], {}).get('generator'), sort_keys=True) != json.dumps(s.get('generator'), sort_keys=True)]
    grounds = {g['place']: g for g in local.get('grounds', [])}
    newg = [g for g in job.get('grounds', []) if json.dumps(grounds.get(g['place'], {}).get('generator'), sort_keys=True) != json.dumps(g.get('generator'), sort_keys=True)]
    files = []
    for s in new:
        if s.get('approval') != APPROVAL: sys.exit('refusing ' + s['key'] + ': approval must stay pending')
        files += [s['file']] + [x['file'] for x in (s.get('mobile'), s.get('shadow')) if x]
    for g in newg:
        if g.get('approval') != APPROVAL: sys.exit('refusing ground ' + g['place'])
        for season in ('summer', 'winter'): files += [g[season]['file'], g[season]['mobile']['file']]
    for f in files:
        if not NAME.match(f): sys.exit('refusing file name ' + f)
        if not os.path.exists(os.path.join(src, f)): sys.exit('missing ' + f)
    print(len(new), 'sprites,', len(newg), 'grounds,', len(files), 'files to merge')
    if dry: return
    for f in files: shutil.copy2(os.path.join(src, f), os.path.join(DST, f))
    have.update({s['key']: s for s in new}); grounds.update({g['place']: g for g in newg})
    local['sprites'] = sorted(have.values(), key=lambda s: s['key'])
    if grounds: local['grounds'] = list(grounds.values())
    for k in ('schema', 'name', 'projection'):
        if k in job: local[k] = job[k]
    tmp = os.path.join(DST, 'manifest.json.tmp'); json.dump(local, open(tmp, 'w'), indent=1); os.replace(tmp, os.path.join(DST, 'manifest.json'))
    print('merged')

if __name__ == '__main__': main(sys.argv[1], '--dry-run' in sys.argv)
