"""Turns licensed library models into self-contained copies the game's 3D gate can check, and says what stops the rest.
Standard library only. Originals are read, never changed. Nothing is approved here: licence confirmation and art approval stay with people."""
import json, pathlib, re, struct
import assets

RULES = json.loads((pathlib.Path(__file__).parent / 'budgets.json').read_text())
# The tiers a class may use, tightest first; the first one that fits is chosen.
TIERS = {'weapon or shield': ('prop',), 'furniture': ('prop',), 'static prop': ('prop',), 'animated object': ('prop',), 'nature': ('foliage', 'prop', 'tree'),
         'architecture': ('prop', 'building', 'building-hero'), 'animated character or creature': ('npc', 'mount', 'hero'), 'rigged, no clips': ('npc', 'mount', 'hero')}
LICENCES = {'CC0': 'CC0-1.0', 'CC0 1.0': 'CC0-1.0', 'CC0-1.0': 'CC0-1.0', 'MIT': 'MIT'}
MIME = {'png': 'image/png', 'jpeg': 'image/jpeg', 'ktx2': 'image/ktx2'}
MAX_IMAGE = 64 * 1024 * 1024


class Blocked(Exception):
    """The model cannot be prepared by a machine; the text says why."""


def pack(path, root):
    """The model's bytes with every external texture moved inside. Geometry, skins and clips are carried over byte for byte."""
    path, root = path.resolve(), root.resolve()
    doc, binary = assets.read_glb(path)
    buffers = doc.get('buffers', [])
    if any('uri' in b for b in buffers) or len(buffers) > 1:
        raise Blocked('geometry is stored outside the file')
    unsupported = sorted(set(doc.get('extensionsRequired', [])) - set(RULES['requiredExtensions']))
    if unsupported:
        raise Blocked('needs unsupported extension ' + ', '.join(unsupported))
    out, packed = bytearray(binary[:buffers[0]['byteLength']] if buffers else b''), 0
    for image in doc.get('images', []):
        if 'bufferView' in image:
            v = doc['bufferViews'][image['bufferView']]
            data = bytes(binary[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])
        else:
            uri = str(image.get('uri', ''))
            source = (path.parent / uri).resolve()
            if not uri or ':' in uri or not source.is_relative_to(root) or not source.is_file():
                raise Blocked('texture not found beside the model: ' + uri[:80])
            if assets.licence(root, source) != assets.licence(root, path):
                raise Blocked('texture is under a different licence record: ' + uri[:80])
            if source.stat().st_size > MAX_IMAGE:
                raise Blocked('texture is too large to embed')
            data = source.read_bytes()
        kind = assets.image_size(data)[0]
        if kind not in MIME:
            raise Blocked(f'{kind} texture; the game accepts PNG, JPEG or KTX2')
        if 'bufferView' not in image:
            out += b'\0' * (-len(out) % 4)
            doc.setdefault('bufferViews', []).append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data)})
            out += data
            del image['uri']
            image.update(bufferView=len(doc['bufferViews']) - 1, mimeType=MIME[kind])
            packed += 1
    if not packed:
        return None  # already self-contained: the original is used as it is
    out += b'\0' * (-len(out) % 4)
    doc['buffers'] = [{'byteLength': len(out)}]
    text = json.dumps(doc, separators=(',', ':'), ensure_ascii=False).encode()
    text += b' ' * (-len(text) % 4)
    body = struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(out), b'BIN\0') + bytes(out)
    return b'glTF' + struct.pack('<II', 2, 12 + len(body)) + body


def measure(path):
    """The four figures the game's gate records, counted its way (a mesh drawn by several nodes counts each time)."""
    doc, _ = assets.read_glb(path)
    info = assets.inspect(path)
    acc, uses = doc.get('accessors', []), {}
    for n in doc.get('nodes', []):
        if 'mesh' in n:
            uses[n['mesh']] = uses.get(n['mesh'], 0) + 1
    triangles = 0
    for i, mesh in enumerate(doc.get('meshes', [])):
        for p in mesh.get('primitives', []):
            count, mode = acc[p['indices'] if 'indices' in p else p['attributes']['POSITION']]['count'], p.get('mode', 4)
            triangles += (count // 3 if mode == 4 else max(0, count - 2) if mode in (5, 6) else 0) * max(1, uses.get(i, 0))
    edges = [max(t.get('width') or 0, t.get('height') or 0) for t in info['textures']]
    return {'triangles': triangles, 'bytes': path.stat().st_size, 'textureBytes': sum(t.get('bytes', 0) for t in info['textures']), 'maxTextureEdge': max(edges, default=0)}


def tier(kind, figures):
    """(tier, None), or (None, what is over in the roomiest tier this class may use)."""
    names = TIERS.get(kind, ())
    for name in names:
        if all(figures[k] <= RULES['tiers'][name][k] for k in figures):
            return name, None
    if not names:
        return None, 'no budget tier for: ' + kind
    limit = RULES['tiers'][names[-1]]
    return None, f'over the {names[-1]} budget: ' + ', '.join(f'{k} {figures[k]} > {int(limit[k])}' for k in figures if figures[k] > limit[k])


def slug(rel):
    parts = [p for p in pathlib.PurePosixPath(rel).with_suffix('').parts if p.lower() not in ('library-127', 'packs', 'optimized', 'models', 'glb format', 'gltf format')]
    return re.sub(r'-+', '-', re.sub(r'[^a-z0-9]+', '-', '-'.join(parts).lower())).strip('-')[:120]


def build(root, scope, out, beat=lambda: None):
    """Writes prepared models into out. Returns (worklist, summary); the same library gives the same files."""
    records, _ = assets.build(root, scope, 'manifest', beat)
    work, names, ready, blocked = [], set(), 0, {}
    for r in records:
        if 'duplicateOf' in r:
            continue
        beat()
        item = {'source': r['path'], 'sourceSha256': r['sha256'], 'class': r['class'], 'licenceRecord': r['licence']['record']}
        path, written = root / r['path'], None
        try:
            licence = LICENCES.get(r['licence']['licence'])
            if r['licence']['status'] != 'recorded' or not licence:
                raise Blocked('licence ' + (r['licence']['status'] if r['licence']['status'] != 'recorded' else 'not one the game accepts: ' + r['licence']['licence']))
            if 'glb' not in r:
                raise Blocked('unreadable')
            data, name = pack(path, root), slug(r['path'])
            if name in names:
                name += '-' + r['sha256'][:8]
            names.add(name)
            if data:
                written = out / (name + '.glb')
                written.write_bytes(data)
                path = written
                same = lambda i: (i['triangles'], i['vertices'], i['skeletons'], i['animations'], i['materials'], i['boundsLocal'])
                if same(assets.inspect(path)) != same(r['glb']):
                    raise Blocked('the packed copy differs from the original')
            figures = measure(path)
            chosen, over = tier(r['class'], figures)
            if not figures['triangles']:
                raise Blocked('no visible geometry')
            if not chosen:
                raise Blocked(over)
            pack_name = next((p for p in pathlib.PurePosixPath(r['path']).parts[:-1] if p not in ('library-127', 'packs', 'optimized')), None)
            item['candidate'] = {'id': f"model:{RULES['tiers'][chosen]['group']}:{name}", 'use': 'library', 'version': 1, 'category': 'model3d', 'format': 'glb', 'file': name + '.glb', 'sha256': assets.sha256(path),
                                 'tier': chosen, **figures, 'licence': {'id': licence, 'webglDelivery': None, 'commercialUse': None}, 'provenance': {'method': 'acquired pack', 'source': pack_name, 'url': None},
                                 'approval': {'status': 'pending'}}
            item['packed'] = bool(data)
            ready += 1
        except (Blocked, OSError, ValueError, KeyError, IndexError, TypeError, struct.error) as e:
            if written:
                written.unlink(missing_ok=True)
            item['blocked'] = str(e) if isinstance(e, Blocked) else f'{type(e).__name__}: {e}'[:200]
            key = item['blocked'].split(':')[0]
            blocked[key] = blocked.get(key, 0) + 1
        work.append(item)
    tiers = {}
    for i in work:
        if 'candidate' in i:
            tiers[i['candidate']['tier']] = tiers.get(i['candidate']['tier'], 0) + 1
    return work, {'scope': scope, 'stage': 'prepare', 'models': len(work), 'ready': ready, 'packed': sum(i.get('packed', False) for i in work), 'tiers': dict(sorted(tiers.items())),
                  'blocked': dict(sorted(blocked.items(), key=lambda kv: -kv[1])), 'stillNeeds': 'a person to confirm each licence record and approve the art'}
