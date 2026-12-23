"""Deterministic GLB inspection, classification and manifests. Standard library only; reads originals, never writes beside them."""
import hashlib, json, pathlib, re, struct

SCOPES = {'optimized': 'optimized', 'library-127': 'library-127', 'all': '.'}
MAX_JSON = 64 * 1024 * 1024
# Licence names looked for in a text record. Anything else is left for a person to read.
NAMES = (('CC0', r'\bCC0\b|creative commons zero|publicdomain/zero'), ('CC-BY-NC', r'CC[- ]BY[- ]NC|noncommercial'), ('CC-BY-SA', r'CC[- ]BY[- ]SA|share-?alike'),
         ('CC-BY', r'CC[- ]BY\b|creativecommons\.org/licenses/by/'), ('MIT', r'\bMIT License\b'), ('Apache-2.0', r'Apache License'), ('OFL', r'SIL Open Font License'))


def sha256(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def files(root, scope):
    base = (root / SCOPES[scope]).resolve()
    if not base.is_relative_to(root.resolve()) or not base.is_dir():
        raise ValueError('scope is not a folder of the asset root')
    return sorted(p for p in base.rglob('*.glb') if p.is_file() and not p.is_symlink() and p.resolve().is_relative_to(root.resolve())
                  and not any(part.startswith('.') for part in p.relative_to(root).parts))


def image_size(b):
    if b[:8] == b'\x89PNG\r\n\x1a\n':
        return ('png', *struct.unpack('>II', b[16:24]))
    if b[:2] == b'\xff\xd8':
        i = 2
        while i + 9 < len(b):
            if b[i] != 0xFF:
                break
            marker, n = b[i + 1], struct.unpack('>H', b[i + 2:i + 4])[0]
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                h, w = struct.unpack('>HH', b[i + 5:i + 9])
                return ('jpeg', w, h)
            i += 2 + n
        return ('jpeg', None, None)
    if b[:12] == b'\xabKTX 20\xbb\r\n\x1a\n':
        return ('ktx2', *struct.unpack('<II', b[20:28]))
    if b[:4] == b'RIFF' and b[8:12] == b'WEBP':
        if b[12:16] == b'VP8X':
            return ('webp', 1 + int.from_bytes(b[24:27], 'little'), 1 + int.from_bytes(b[27:30], 'little'))
        return ('webp', None, None)
    return ('unknown', None, None)


def read_glb(path):
    with path.open('rb') as f:
        head = f.read(12)
        if len(head) < 12 or head[:4] != b'glTF':
            raise ValueError('not a GLB file')
        version, length = struct.unpack('<II', head[4:])
        if version != 2 or length != path.stat().st_size:
            raise ValueError('wrong glTF version or truncated file')
        n, kind = struct.unpack('<I4s', f.read(8))
        if kind != b'JSON' or n > MAX_JSON:
            raise ValueError('missing or oversized JSON chunk')
        doc = json.loads(f.read(n))
        rest = f.read(8)
        binary = f.read(struct.unpack('<I', rest[:4])[0]) if len(rest) == 8 else b''
    return doc, binary


def inspect(path):
    doc, binary = read_glb(path)
    acc, views = doc.get('accessors', []), doc.get('bufferViews', [])
    per_mesh, vertices, lo, hi = [], 0, [None] * 3, [None] * 3
    for mesh in doc.get('meshes', []):
        triangles = 0
        for p in mesh.get('primitives', []):
            position = acc[p['attributes']['POSITION']]
            count = acc[p['indices']]['count'] if 'indices' in p else position['count']
            mode = p.get('mode', 4)
            triangles += count // 3 if mode == 4 else max(0, count - 2) if mode in (5, 6) else 0
            vertices += position['count']
            for i in range(3):
                if 'min' in position:
                    lo[i] = position['min'][i] if lo[i] is None else min(lo[i], position['min'][i])
                    hi[i] = position['max'][i] if hi[i] is None else max(hi[i], position['max'][i])
        per_mesh.append(triangles)
    clips = []
    for a in doc.get('animations', []):
        ends = [acc[s['input']].get('max', [0])[0] for s in a.get('samplers', [])]
        clips.append({'name': a.get('name', ''), 'seconds': round(max(ends, default=0), 3), 'channels': len(a.get('channels', []))})
    textures = []
    for image in doc.get('images', []):
        if 'bufferView' in image:
            v = views[image['bufferView']]
            start = v.get('byteOffset', 0)
            kind, w, h = image_size(binary[start:start + v['byteLength']])
            textures.append({'format': kind, 'width': w, 'height': h, 'bytes': v['byteLength']})
        else:
            textures.append({'format': 'external', 'uri': str(image.get('uri', ''))[:200]})
    return {
        'meshes': len(per_mesh), 'triangles': sum(per_mesh), 'vertices': vertices,
        'trianglesDrawn': sum(per_mesh[n['mesh']] for n in doc.get('nodes', []) if 'mesh' in n),
        'boundsLocal': None if lo[0] is None else {'min': lo, 'max': hi},
        'skeletons': [{'name': s.get('name', ''), 'joints': len(s.get('joints', []))} for s in doc.get('skins', [])],
        'animations': clips,
        'materials': [m.get('name', '') for m in doc.get('materials', [])],
        'textures': textures,
        'extensions': sorted(doc.get('extensionsUsed', [])),
    }


def licence(root, path):
    """Only what a record beside the file says. Quarantine folders win; silence is 'unverified', never a guess."""
    rel = path.relative_to(root)
    if any(part.upper().startswith('QUARANTINE') for part in rel.parts):
        return {'status': 'quarantined', 'licence': None, 'record': None}
    folder = path.parent
    while folder != root and folder.is_relative_to(root):
        for name in ('manifest.json', 'LICENSE.txt', 'LICENCE.txt', 'License.txt'):
            record = folder / name
            if not record.is_file() or record.is_symlink():
                continue
            text = record.read_text(errors='replace')[:2_000_000]
            if name.endswith('.json'):
                try:
                    data = json.loads(text)
                    value = data.get('licence') or data.get('license') if isinstance(data, dict) else None
                except ValueError:
                    value = None
                if not value:
                    continue
            else:
                value = ' + '.join(n for n, pattern in NAMES if re.search(pattern, text, re.I)) or None
                if not value:
                    return {'status': 'record to read', 'licence': None, 'record': record.relative_to(root).as_posix()}
            return {'status': 'recorded', 'licence': str(value)[:160], 'record': record.relative_to(root).as_posix()}
        folder = folder.parent
    return {'status': 'unverified', 'licence': None, 'record': None}


def classify(rel, info):
    """A heuristic label from the file's own contents and folder names; it is not a review."""
    if info is None:
        return 'unreadable'
    words = rel.lower()
    if info['skeletons']:
        return 'animated character or creature' if info['animations'] else 'rigged, no clips'
    if info['meshes'] == 0:
        return 'animation only' if info['animations'] else 'empty'
    if info['animations']:
        return 'animated object'
    for label, keys in (('weapon or shield', ('sword', 'axe', 'bow', 'shield', 'spear', 'mace', 'dagger')), ('architecture', ('wall', 'door', 'window', 'floor', 'roof', 'stair', 'tower', 'gate', 'castle', 'house')),
                        ('furniture', ('table', 'chair', 'bench', 'bed', 'chest', 'shelf', 'barrel', 'crate')), ('nature', ('tree', 'rock', 'bush', 'grass', 'fern', 'plant', 'stump', 'log'))):
        if any(k in words for k in keys):
            return label
    return 'static prop'


def build(root, scope, stage, beat=lambda: None):
    """stage: inventory < inspect < classify < manifest. Returns (records, summary); same files give the same records."""
    depth = ('inventory', 'inspect', 'classify', 'manifest').index(stage)
    records, seen = [], {}
    for path in files(root, scope):
        beat()
        rel = path.relative_to(root).as_posix()
        record = {'path': rel, 'bytes': path.stat().st_size, 'sha256': sha256(path)}
        info = None
        if depth >= 1:
            try:
                info = inspect(path)
                record['glb'] = info
            except (OSError, ValueError, KeyError, IndexError, TypeError, struct.error) as e:
                record['error'] = f'{type(e).__name__}: {e}'[:200]
        if depth >= 2:
            record['class'] = classify(rel, info)
        if depth >= 3:
            record['licence'] = licence(root, path)
        if record['sha256'] in seen:
            record['duplicateOf'] = seen[record['sha256']]
        else:
            seen[record['sha256']] = rel
        records.append(record)

    def tally(values):
        out = {}
        for v in values:
            out[v] = out.get(v, 0) + 1
        return dict(sorted(out.items()))

    summary = {'scope': scope, 'stage': stage, 'files': len(records), 'bytes': sum(r['bytes'] for r in records),
               'duplicates': sum('duplicateOf' in r for r in records)}
    if depth >= 1:
        ok = [r['glb'] for r in records if 'glb' in r]
        summary.update(unreadable=len(records) - len(ok), triangles=sum(g['triangles'] for g in ok), skinned=sum(bool(g['skeletons']) for g in ok), animated=sum(bool(g['animations']) for g in ok))
    if depth >= 2:
        summary['classes'] = tally(r['class'] for r in records)
    if depth >= 3:
        summary['licences'] = tally(r['licence']['status'] for r in records)
    return records, summary
