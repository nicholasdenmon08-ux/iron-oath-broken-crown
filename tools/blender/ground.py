# Iron Oath -- baked town floor for the flagship settlement (Cycles), from the exported layout.
#   node scripts/westmark-ground-layout.mjs /tmp/ground.json
#   nice -n 15 Blender -b --factory-startup --python tools/blender/ground.py -- /tmp/ground.json [--samples 32] [--preview DIR]
#   (or ... ground.py -- --walls layout.json, as a remote render job sends it)
# Organic lanes (packed earth, ruts, pebbles, muddy verges), a cobbled market plaza, garden plots, trodden
# yards under the buildings and grass with leaf-card tufts and sea pinks, all procedural. The lanes follow the
# game's walk graph cells exactly (warped only at their edges), so walkability and ownership are untouched.
# Shadows are not painted in: buildings bring their own shadow sprites. Pending Rowan/Merlin review.
import bpy, bmesh, json, math, os, sys, random, hashlib
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
a = sys.argv[sys.argv.index('--') + 1:]
# the layout JSON: positional, or --walls FILE (the remote job packer ships that file as walls.json)
if '--walls' in a: LAYOUT = a[a.index('--walls') + 1]
elif a and not a[0].startswith('--'): LAYOUT = a[0]; a = a[1:]
else: LAYOUT = None  # imported as a library (ground_tiles.py)
sys.argv = sys.argv[:sys.argv.index('--') + 1] + a   # hd.py parses the remaining flags
import kit as K
import hd as H
import numpy as np
SAMPLES = int(H.ARGS.get('samples', 32))
ST = None
lin, shade, NT = K.lin, H.shade, H.NT

def mask_image(data, ppc=6):
    c0, r0, c1, r1 = data['rect']; nc, nr = c1 - c0, r1 - r0
    m = np.zeros((nr * ppc, nc * ppc, 4), np.float32)
    for r, row in enumerate(data['grid']):
        for c, ch in enumerate(row):
            if ch == 'r': m[r * ppc:(r + 1) * ppc, c * ppc:(c + 1) * ppc, 0] = 1
            if ch == 'p': m[r * ppc:(r + 1) * ppc, c * ppc:(c + 1) * ppc, 1] = 1
    for g in data['gardens']:
        m[(g['r'] - r0) * ppc:(g['r'] - r0 + g['h']) * ppc, (g['c'] - c0) * ppc:(g['c'] - c0 + g['w']) * ppc, 2] = 1
    for b in data['buildings']:
        if b['kind'] in ('market',): m[(b['ty'] - r0) * ppc:(b['ty'] - r0 + b['th']) * ppc, (b['tx'] - c0) * ppc:(b['tx'] - c0 + b['tw']) * ppc, 1] = 1; continue
        m[(b['ty'] - r0) * ppc:(b['ty'] - r0 + b['th']) * ppc, (b['tx'] - c0) * ppc:(b['tx'] - c0 + b['tw']) * ppc, 3] = 1
        dc, dr = b['door']  # a worn step of lane from the door to the street
        m[(dr - r0) * ppc:(dr - r0 + 1) * ppc, (dc - c0) * ppc:(dc - c0 + 1) * ppc, 0] = np.maximum(m[(dr - r0) * ppc:(dr - r0 + 1) * ppc, (dc - c0) * ppc:(dc - c0 + 1) * ppc, 0], .8)
    for _ in range(2):  # soften by a box blur (the shader warps the edges further)
        p = np.pad(m, ((2, 2), (2, 2), (0, 0)), mode='edge'); acc = np.zeros_like(m)
        for dy in range(5):
            for dx in range(5): acc += p[dy:dy + m.shape[0], dx:dx + m.shape[1]]
        m = acc / 25
    def image(name, rgb):  # opaque RGB images: the alpha socket of a float image is not a reliable data channel
        im = bpy.data.images.new(name, m.shape[1], m.shape[0], alpha=False, float_buffer=True)
        px = np.ones((m.shape[0], m.shape[1], 4), np.float32); px[..., :3] = rgb
        im.colorspace_settings.name = 'Non-Color'  # first: changing it afterwards regenerates the image and drops the pixels
        im.pixels = px[::-1].ravel(); im.pack(); return im
    yard = np.repeat(m[..., 3:4], 3, axis=2)
    return (image('ground-mask', m[..., :3]), image('ground-yard', yard)), m

def ground_mat(img, winter, flags=False):
    def b(t):
        tc = t.N.new('ShaderNodeTexCoord'); obj = tc.outputs['Object']
        warp = t.n('ShaderNodeTexNoise', Vector=obj, Scale=.55, Detail=3.0); warp2 = t.n('ShaderNodeTexNoise', Vector=obj, Scale=2.2, Detail=2.0)
        off = t.n('ShaderNodeVectorMath', _operation='SUBTRACT'); t.link(warp.outputs['Color'], off.inputs[0]); off.inputs[1].default_value = (.5, .5, .5)
        sc = t.n('ShaderNodeVectorMath', _operation='SCALE'); t.link(off.outputs[0], sc.inputs[0]); sc.inputs['Scale'].default_value = .012
        uv = t.n('ShaderNodeVectorMath', _operation='ADD'); t.link(tc.outputs['UV'], uv.inputs[0]); t.link(sc.outputs[0], uv.inputs[1])
        tex = t.N.new('ShaderNodeTexImage'); tex.image = img[0]; tex.interpolation = 'Cubic'; tex.extension = 'EXTEND'; t.link(uv.outputs[0], tex.inputs['Vector'])
        ytex = t.N.new('ShaderNodeTexImage'); ytex.image = img[1]; ytex.interpolation = 'Cubic'; ytex.extension = 'EXTEND'; t.link(uv.outputs[0], ytex.inputs['Vector'])
        ych = t.n('ShaderNodeSeparateColor', Color=ytex.outputs['Color'])
        ch = t.n('ShaderNodeSeparateColor', Color=tex.outputs['Color'])
        edge = lambda v, lo=.38, hi=.62: t.n('ShaderNodeMapRange', Value=t.math('ADD', v, t.math('MULTIPLY', t.math('SUBTRACT', warp2.outputs['Fac'], .5), .35)), **{'From Min': lo, 'From Max': hi}).outputs[0]
        lane, plaza, garden, yard = edge(ch.outputs[0]), edge(ch.outputs[1], .45, .6), edge(ch.outputs[2], .5, .58), edge(ych.outputs[0], .3, .5)
        verge = t.math('MULTIPLY', edge(ch.outputs[0], .12, .4), t.math('SUBTRACT', 1.0, lane))
        n1 = t.noise(obj, .35, 4); n2 = t.noise(obj, 3.0, 6, .6); fine = t.noise(obj, 40, 2, .7)
        # grass: tonal patches, clover, dry tussocks
        # round 4: olive and straw values (the spring green read over-saturated against the granite and the references)
        grass = t.ramp(n1, [(.3, shade('#525c36', 1.0)), (.5, shade('#636a3c', 1.0)), (.7, shade('#767446', 1.0))])
        grass = t.mix(t.math('MULTIPLY', t.math('GREATER_THAN', n2, .6), .65), grass, shade('#968a58', 1.0))   # dry straw tussocks
        grass = t.mix(.55, grass, t.ramp(fine, [(.3, (.7, .7, .7, 1)), (.7, (1.15, 1.15, 1.15, 1))]), 'MULTIPLY')
        # lanes: packed earth, darker ruts, pale pebbles, wet hollows
        earth = t.ramp(n2, [(.3, shade('#625848', 1.0)), (.6, shade('#746856', 1.0)), (.8, shade('#857a66', 1.0))])  # granite grit, not ochre
        pv = t.n('ShaderNodeTexVoronoi', Vector=obj, Scale=14.0, Randomness=1.0)
        pebble = t.math('LESS_THAN', pv.outputs['Distance'], .16)
        earth = t.mix(t.math('MULTIPLY', pebble, .8), earth, shade('#a89c88', 1.0))
        rut = t.math('MULTIPLY', t.math('GREATER_THAN', t.noise(t.coords('wall', (1, 1, 1)), 6, 2), .6), .35)
        earth = t.mix(rut, earth, shade('#54473a', 1.0))
        hollow = t.math('MULTIPLY', t.math('GREATER_THAN', t.noise(obj, 1.1, 3), .7), .7)
        earth = t.mix(hollow, earth, shade('#4a4036', 1.0))
        # plaza: granite setts with worn joints
        cv = t.n('ShaderNodeTexVoronoi', Vector=t.n('ShaderNodeMapping', Vector=obj, Scale=(4.2, 4.2, 4.2)).outputs[0], Scale=1.0, Randomness=.75, _feature='DISTANCE_TO_EDGE')
        cc = t.n('ShaderNodeTexVoronoi', Vector=t.n('ShaderNodeMapping', Vector=obj, Scale=(4.2, 4.2, 4.2)).outputs[0], Scale=1.0, Randomness=.75)
        sett = t.ramp(t.n('ShaderNodeSeparateColor', Color=cc.outputs['Color']).outputs[0], [(0, shade('#77736a', 1.0)), (.5, shade('#8e897e', 1.0)), (.8, shade('#9a8e7a', 1.0)), (1, shade('#6a6c70', 1.0))])
        joint = t.n('ShaderNodeMapRange', Value=cv.outputs['Distance'], **{'From Min': .02, 'From Max': .09}).outputs[0]
        cob = t.mix(joint, shade('#4a4438', 1.0), sett)
        cob = t.mix(t.math('MULTIPLY', t.math('GREATER_THAN', n2, .66), .5), cob, shade('#5a5a3a', 1.0))   # moss in the joints at the edges
        setts_col = cob
        if flags:  # round 4: the market square is paved in large granite flags, so it reads as a place apart from the sett lanes
            fw = t.n('ShaderNodeVectorMath', _operation='SUBTRACT'); t.link(t.n('ShaderNodeTexNoise', Vector=obj, Scale=.9, Detail=2.0).outputs['Color'], fw.inputs[0]); fw.inputs[1].default_value = (.5, .5, .5)
            fs = t.n('ShaderNodeVectorMath', _operation='SCALE'); t.link(fw.outputs[0], fs.inputs[0]); fs.inputs['Scale'].default_value = .22   # hand-laid, not ruled
            fv = t.n('ShaderNodeVectorMath', _operation='ADD'); t.link(obj, fv.inputs[0]); t.link(fs.outputs[0], fv.inputs[1]); fv = fv.outputs[0]
            br = t.n('ShaderNodeTexBrick', Vector=fv, Scale=1.0, **{'Mortar Size': .035, 'Mortar Smooth': .3, 'Brick Width': 1.35, 'Row Height': .9, 'Bias': 0})
            br.offset = .37; br.offset_frequency = 2; br.squash = .7; br.squash_frequency = 3
            br.inputs['Color1'].default_value = (0, 0, 0, 1); br.inputs['Color2'].default_value = (1, 1, 1, 1); br.inputs['Mortar'].default_value = (0, 0, 0, 1)
            per = t.n('ShaderNodeSeparateColor', Color=br.outputs['Color']).outputs[0]
            flag = t.ramp(per, [(0, shade('#77716a', 1.0)), (.35, shade('#8e877a', 1.0)), (.7, shade('#9e9482', 1.0)), (1, shade('#838280', 1.0))])
            flag = t.mix(.45, flag, t.ramp(t.noise(obj, 6, 5, .6), [(.3, (.82, .82, .8, 1)), (.7, (1.1, 1.09, 1.06, 1))]), 'MULTIPLY')
            worn_f = t.math('MULTIPLY', t.math('GREATER_THAN', t.noise(obj, .7, 3), .55), .3)       # polished, paler paths of wear
            flag = t.mix(worn_f, flag, shade('#a49c8a', 1.0))
            fj = br.outputs['Fac']
            cob = t.mix(fj, flag, shade('#3e3a30', 1.0))
            cob = t.mix(t.math('MULTIPLY', fj, t.math('GREATER_THAN', n2, .55)), cob, shade('#4e5432', 1.0))   # moss and grit in the joints
            joint = t.math('SUBTRACT', 1.0, fj)
        # gardens: tilled rows with greens; yards: trodden earth and straw
        rows = t.n('ShaderNodeTexWave', Vector=obj, Scale=1.6, Distortion=1.0); rows.bands_direction = 'X'
        soil = t.mix(rows.outputs['Fac'], shade('#4a3a2a', 1.0), shade('#5e4a34', 1.0))
        soil = t.mix(t.math('MULTIPLY', t.math('GREATER_THAN', t.noise(obj, 9, 2), .58), .9), soil, shade('#4e7a30', 1.0))
        yardc = t.mix(t.math('MULTIPLY', t.math('GREATER_THAN', fine, .6), .5), shade('#5e5242', 1.0), shade('#8e7e50', 1.0))
        col = t.mix(verge, grass, t.mix(.5, shade('#6a6040', 1.0), grass))
        # worn sett paving down the crown of the lanes, in patches where the earth has broken through
        setts = t.math('MULTIPLY', edge(ch.outputs[0], .72, .95), t.math('GREATER_THAN', t.noise(obj, .45, 3), .44))
        col = t.mix(lane, col, earth); col = t.mix(setts, col, setts_col); col = t.mix(garden, col, soil); col = t.mix(yard, col, yardc); col = t.mix(plaza, col, cob)
        h = t.math('ADD', t.math('MULTIPLY', fine, .3), t.math('MULTIPLY', t.math('MAXIMUM', plaza, setts), t.math('MULTIPLY', joint, .9)))
        h = t.math('ADD', h, t.math('MULTIPLY', lane, t.math('MULTIPLY', pebble, .4)))
        # elevation cues: broad undulations in the open grass (shading only; the walk graph is flat by design)
        swell = t.math('MULTIPLY', t.noise(obj, .12, 2), t.math('SUBTRACT', 1.0, t.math('ADD', lane, t.math('ADD', plaza, yard))))
        h = t.math('ADD', h, t.math('MULTIPLY', swell, 6.0))
        crown = t.n('ShaderNodeMapRange', Value=swell, **{'From Min': .42, 'From Max': .72}); crown.interpolation_type = 'SMOOTHSTEP'
        col = t.mix(t.math('MULTIPLY', crown.outputs[0], .3), col, shade('#8e8654', 1.0))   # sunlit crowns dry to straw (soft edges, no camouflage)
        rough = t.math('SUBTRACT', .92, t.math('MULTIPLY', t.math('MULTIPLY', hollow, lane), .55))
        if winter:
            cover = t.math('SUBTRACT', 1.0, t.math('MULTIPLY', t.math('ADD', lane, plaza), .7))
            snowy = t.math('GREATER_THAN', t.math('ADD', t.math('MULTIPLY', n2, .5), t.math('MULTIPLY', cover, .7)), .55)
            col = t.mix(t.math('MULTIPLY', snowy, .95), col, t.ramp(fine, [(.3, shade('#dfe6ee', 1.0)), (.7, shade('#f4f7fa', 1.0))]))
            col = t.mix(t.math('MULTIPLY', lane, .35), col, shade('#5a5246', 1.0))  # slush
        t.finish(col, h, rough=rough, bump=.6, dist=.03, bevel=0)
    return H.material('ground-' + ('winter' if winter else 'summer') + ('-flags' if flags else ''), b)

def scatter(k, data, m, winter, st=None):
    """Grass tufts, sea pinks, granite field stones and dry-stone garden walls (never on lanes, plaza or footprints)."""
    c0, r0, c1, r1 = data['rect']; R = random.Random(5); ppc = m.shape[0] // (r1 - r0)
    pts, pinks = [], []
    if st is not None:
        rock = st.rubble
        for i in range(int((c1 - c0) * (r1 - r0) * .06)):
            c, r = R.uniform(0, c1 - c0 - .01), R.uniform(0, r1 - r0 - .01); px = m[int(r * ppc), int(c * ppc)]
            if px[0] > .25 or px[1] > .1 or px[3] > .05 or px[2] > .2 or not (px[0] > .04 or R.random() < .3): continue
            k.blob(rock, (c * K.T, -r * K.T, .05), .12 + R.random() * .18, R.random() * 1e6, sub=1, jit=.3, sz=.55)
        for g in data['gardens']:  # low dry-stone walls round the garden plots
            gc, gr = g['c'] - c0, g['r'] - r0; x0, y0, x1, y1 = gc * K.T, -gr * K.T, (gc + g['w']) * K.T, -(gr + g['h']) * K.T
            H.dry_wall(k, st, [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0 - .9)], .45, g['c'] * 31 + g['r'])
    for i in range(int((c1 - c0) * (r1 - r0) * 1.8)):
        c, r = R.uniform(0, c1 - c0 - .01), R.uniform(0, r1 - r0 - .01); px = m[int(r * ppc), int(c * ppc)]
        if px[0] > .3 or px[1] > .2 or px[3] > .1 or px[2] > .3: continue
        near = px[0] > .06  # the verge: denser tufts where feet don't reach
        if near or R.random() < .35: pts.append((c * K.T, -r * K.T, 0))
        if not winter and R.random() < .05: pinks.append((c * K.T, -r * K.T, 0))
    H.grass_tufts(k, pts, 3, 'winter' if winter else 'summer')
    for i, p in enumerate(pinks): H.sea_pinks(k, p, 4, i)
    return len(pts), len(pinks)

def main():
    data = json.load(open(LAYOUT)); place = data['place']; c0, r0, c1, r1 = data['rect']; nc, nr = c1 - c0, r1 - r0
    out_dir = H.PREVIEW or H.OUT; os.makedirs(out_dir, exist_ok=True)
    global ST
    sc, co, root, frm = H.setup(); sc.cycles.samples = SAMPLES; ST = H.HDStyle('Westmark'); H.HD_ST = ST
    img, m = mask_image(data)
    mpath = os.path.join(H.OUT, 'manifest.json'); man = json.load(open(mpath))
    sha = hashlib.sha256(open(os.path.abspath(__file__), 'rb').read() + open(LAYOUT, 'rb').read()).hexdigest()[:16]
    entry = {'place': place, 'kingdom': data['kingdom'], 'fingerprint': data['fingerprint'], 'rect': data['rect'], 'origin': 'rect-corner',
             'licence': K.LICENCE, 'approval': K.APPROVAL, 'generator': {'script': 'tools/blender/ground.py', 'layout': 'scripts/westmark-ground-layout.mjs', 'sha256_16': sha, 'blender': bpy.app.version_string, 'samples': SAMPLES}}
    for season in [s for s in ('summer', 'winter') if s in H.SEASONS_ON]:
        winter = season == 'winter'
        for o in list(bpy.data.objects):
            if o.type == 'MESH': bpy.data.objects.remove(o, do_unlink=True)
        me = bpy.data.meshes.new('floor'); bm = bmesh.new(); uvl = bm.loops.layers.uv.new()
        W, D = nc * K.T, nr * K.T
        f = bm.faces.new([bm.verts.new(v) for v in ((0, -D, 0), (W, -D, 0), (W, 0, 0), (0, 0, 0))])
        for loop, uv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): loop[uvl].uv = uv
        bm.to_mesh(me); bm.free(); floor = bpy.data.objects.new('floor', me); sc.collection.objects.link(floor); floor.parent = root
        floor.data.materials.append(ground_mat(img, winter))
        k = K.Kit(); n_t, n_p = scatter(k, data, m, winter, ST); objs = k.build(root)
        xs, ys = H.bounds([floor])
        Wpx, Hpx, to_px, left, top = H.framing(sc, co, xs, ys, K.PPM, pad=4)
        stem = (data['kingdom'] + '-ground-' + place + '-' + season).lower()
        f1, fh = stem + '.webp', stem + '@half.webp'
        if H.ARGS.get('check'):  # build-only dry run (no render): scene, materials, scatter and framing
            print('CHECK', season, Wpx, 'x', Hpx, 'tufts', n_t, 'pinks', n_p, flush=True); K.clear_kit(objs); continue
        H.save_webp(sc, os.path.join(out_dir, f1), 80)
        H.downscale(os.path.join(out_dir, f1), os.path.join(out_dir, fh), Wpx, Hpx)
        entry[season] = {'file': f1, 'size': [Wpx, Hpx], 'res': 1, 'anchor': to_px((0, 0, 0)), 'mobile': {'file': fh, 'size': [Wpx // 2, Hpx // 2], 'res': .5}}
        print('GROUND', season, Wpx, 'x', Hpx, 'tufts', n_t, 'pinks', n_p, flush=True)
        K.clear_kit(objs)
    if not H.PREVIEW and not H.ARGS.get('check'):
        man['grounds'] = [g for g in man.get('grounds', []) if g['place'] != place] + [entry]
        with open(mpath, 'w') as fh_: json.dump(man, fh_, indent=1)
    print('DONE ground', place, flush=True)

if __name__ == '__main__':
    if '--tiles' in a: import ground_tiles  # layout-free seamless tiles (ground_tiles.py runs on import); the same signed job flow
    else: main()
