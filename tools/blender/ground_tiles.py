# Iron Oath -- seamless Westmark ground material tiles (Cycles), for any settlement layout.
#   nice -n 15 Blender -b --factory-startup --python tools/blender/ground_tiles.py -- [--period 8] [--samples 32] [--preview DIR]
#   remote (the pod runner accepts hd.py and ground.py): tools/blender/remote/submit-job.sh --script ground -- --tiles --seasons summer,winter
# The baked town floor (ground.py) is bound to one exact layout, and a living town re-plans its streets and
# houses as its people change, so that floor rarely matches. These tiles are layout-free: grass, lane, sett
# plaza and garden soil rendered in the game projection over a plane of N x N cells, cut to the screen
# rectangle 64N x 32N px that repeats exactly under the isometric lattice, and made seamless by cross-fading
# each tile with the rendered ground one lattice step away (the same lighting and scale). The canvas painter
# (iso-town.js paintGround) fills the live layout's lanes, plaza and gardens with them as repeating patterns.
# Procedural, our own scripts only; pending Rowan/Merlin review.
import bpy, bmesh, json, os, sys, hashlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import ground as G
import kit as K
import hd as H
import numpy as np

N = int(H.ARGS.get('period', 8)); SAMPLES = int(H.ARGS.get('samples', 32))
KINDS = {'grass': None, 'lane': 0, 'plaza': 1, 'garden': 2}   # mask channel per kind (None: open grass)

def masks(kind, M, ppc=6):
    m = np.zeros((M * ppc, M * ppc, 4), np.float32)
    if KINDS[kind] is not None: m[..., KINDS[kind]] = 1
    def image(name, rgb):
        im = bpy.data.images.new(name, m.shape[1], m.shape[0], alpha=False, float_buffer=True)
        im.colorspace_settings.name = 'Non-Color'
        px = np.ones((m.shape[0], m.shape[1], 4), np.float32); px[..., :3] = rgb; im.pixels = px.ravel(); im.pack(); return im
    return (image('tile-mask-' + kind, m[..., :3]), image('tile-yard-' + kind, np.zeros_like(m[..., :3]))), m

def seamless(I, Wt, Ht, f=.22):
    """I: (2Ht, 2Wt, 3) render. Tile T with T(0) == T(Wt) and T(0) == T(Ht) by blending I with its lattice-shifted copies."""
    u = np.arange(Wt) / (f * Wt); v = np.arange(Ht) / (f * Ht)
    s = lambda x: np.clip(x, 0, 1) ** 2 * (3 - 2 * np.clip(x, 0, 1))
    a = s(u)[None, :, None]; b = s(v)[:, None, None]
    I00, I10, I01, I11 = I[:Ht, :Wt], I[:Ht, Wt:2 * Wt], I[Ht:2 * Ht, :Wt], I[Ht:2 * Ht, Wt:2 * Wt]
    return a * b * I00 + (1 - a) * b * I10 + a * (1 - b) * I01 + (1 - a) * (1 - b) * I11

def main():
    sc, co, root, frm = H.setup(); sc.cycles.samples = SAMPLES; st = H.HDStyle('Westmark'); H.HD_ST = st; G.ST = st
    sc.render.film_transparent = False
    out_dir = H.PREVIEW or H.OUT; os.makedirs(out_dir, exist_ok=True)
    M = 4 * N + 2; W = M * K.T; Wt, Ht = 64 * N, 32 * N
    files = {}
    for season in [s for s in ('summer', 'winter') if s in H.SEASONS_ON]:
        winter = season == 'winter'; files[season] = {}
        for kind in KINDS:
            for o in list(bpy.data.objects):
                if o.type == 'MESH': bpy.data.objects.remove(o, do_unlink=True)
            for nm in ('ground-' + season, 'ground-' + season + '-flags'): H.MATS.pop(nm, None)   # cached by name; each kind has its own masks
            img, m = masks(kind, M)
            me = bpy.data.meshes.new('tile'); bm = bmesh.new(); uvl = bm.loops.layers.uv.new()
            f = bm.faces.new([bm.verts.new(v) for v in ((0, -W, 0), (W, -W, 0), (W, 0, 0), (0, 0, 0))])
            for loop, uv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): loop[uvl].uv = uv
            bm.to_mesh(me); bm.free(); plane = bpy.data.objects.new('tile', me); sc.collection.objects.link(plane); plane.parent = root
            plane.data.materials.append(G.ground_mat(img, winter, flags=kind == 'plaza'))   # round 4: the plaza is flagged, the lanes keep setts
            objs = []
            if kind == 'grass':   # leaf-card tufts, sea pinks and the odd granite field stone, as on the open ground
                k = K.Kit(); G.scatter(k, {'rect': [0, 0, M, M], 'gardens': []}, m, winter, st); objs = k.build(root)
            from mathutils import Vector
            ctr = Vector((W / 2, -W / 2, 0)); cx, cy = ctr.dot(K.RIGHT), ctr.dot(K.UP)
            ex, ey = (Wt - .01) / K.PPM, (Ht - .01) / K.PPM
            Wpx, Hpx, *_ = H.framing(sc, co, [cx - ex, cx + ex], [cy - ey, cy + ey], K.PPM, pad=0)
            assert (Wpx, Hpx) == (2 * Wt, 2 * Ht), (Wpx, Hpx)
            raw = os.path.join(out_dir, '_tile-raw.png'); sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGB'
            sc.render.filepath = raw; bpy.ops.render.render(write_still=True)
            im = bpy.data.images.load(raw); I = np.array(im.pixels[:], np.float32).reshape(Hpx, Wpx, 4)[::-1, :, :3]; bpy.data.images.remove(im); os.remove(raw)
            T = seamless(I, Wt, Ht)
            name = 'westmark-tile-' + kind + '-' + season + '.webp'
            ti = bpy.data.images.new('tile-out', Wt, Ht, alpha=False); px = np.ones((Ht, Wt, 4), np.float32); px[..., :3] = T
            ti.pixels = px[::-1].ravel(); ti.filepath_raw = os.path.join(out_dir, name); ti.file_format = 'WEBP'
            try: ti.save(filepath=os.path.join(out_dir, name), quality=82)
            except TypeError: ti.save()
            bpy.data.images.remove(ti)
            if objs: K.clear_kit(objs)
            files[season][kind] = name
            print('TILE', season, kind, Wt, 'x', Ht, flush=True)
    if H.PREVIEW: print('DONE tiles (preview)', flush=True); return
    mpath = os.path.join(H.OUT, 'manifest.json'); man = json.load(open(mpath))
    sha = hashlib.sha256(open(os.path.abspath(__file__), 'rb').read() + open(os.path.join(HERE, 'ground.py'), 'rb').read()).hexdigest()[:16]
    man.setdefault('tiles', {})['Westmark'] = {'period': N, 'size': [Wt, Ht], 'res': 1, **files, 'licence': K.LICENCE, 'approval': K.APPROVAL,
        'generator': {'script': 'tools/blender/ground_tiles.py', 'sha256_16': sha, 'blender': bpy.app.version_string, 'samples': SAMPLES}}
    with open(mpath, 'w') as fh: json.dump(man, fh, indent=1)
    print('DONE tiles', flush=True)

main()
