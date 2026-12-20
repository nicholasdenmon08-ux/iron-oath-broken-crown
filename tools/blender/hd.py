# Iron Oath -- high-fidelity Westmark kit (Cycles), the production successor of kit.py's provisional Eevee bake.
#
# Same projection, manifest contract and building recipes as kit.py (imported), with:
#   * Cycles path tracing (Metal GPU when present), OpenImageDenoise, sky + canonical sun (az 225, el 40);
#   * procedural PBR materials: rubble / coursed granite with per-stone colour, mortar relief, speckle,
#     lichen, damp and grime; worn whitewash over granite; weathered oak grain; leaded glazing; rolled thatch
#     strands; bevel-shader edges everywhere;
#   * individually modelled slates (irregular edges, per-slate colour, lichen) laid on every slate roof;
#   * dressing: flashings and pots, dormers, outside stairs, garden walls, gates, washing lines, creels,
#     crates, nets, ivy, sea pinks;
#   * leaf-card trees, gorse and pines with procedural (in-memory) foliage textures;
#   * per sprite: colour at 2x and 1x (mobile) WebP plus a separate shadow sprite from a shadow catcher
#     (shadows are never painted into the colour sprite).
# Original work: nothing downloaded, every texture is computed. Output is engine art pending Rowan/Merlin review.
#
#   nice -n 15 Blender -b --factory-startup --python tools/blender/hd.py -- [--only house,tree] [--samples 48] [--preview DIR]
import bpy, bmesh, math, json, os, sys, random, hashlib, time, zlib
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import kit as K
import numpy as np

def argv():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out = {}
    for i, k in enumerate(a):
        if k.startswith('--'): out[k[2:]] = a[i + 1] if i + 1 < len(a) and not a[i + 1].startswith('--') else True
    return out
ARGS = argv()
OUT = os.path.join(K.REPO, ARGS.get('out', 'assets/baked/westmark'))
PREVIEW = ARGS.get('preview')
ONLY = [s for s in str(ARGS.get('only', '')).split(',') if s]
SAMPLES = int(ARGS.get('samples', 48))
SHADOW_SAMPLES = int(ARGS.get('shadow-samples', 24))
QUALITY = int(ARGS.get('quality', 82))
META_ONLY = bool(ARGS.get('meta-only'))  # rebuild manifest entries for sprites already rendered (no rendering)
SEASONS_ON = str(ARGS.get('seasons', 'summer,autumn,winter')).split(',')
# round 5: baked light sets. 'day' is the canonical midday rig; the others are rendered into each sprite's `lights.<set>`
# (same framing, anchors and hit polygon as the day sprite, so the engine can swap textures by the in-game hour/weather)
LIGHT_SETS = {
    'day':      dict(az=K.SUN_AZ, el=K.SUN_EL, energy=5.2, col='#ffe6c8', angle=2.0, sky=.085, skymix='#ffeedd', exposure=.1, glow=0),
    'evening':  dict(az=240, el=13, energy=4.0, col='#ffbe80', angle=1.5, sky=.11, skymix='#d8e2ff', exposure=.2, glow=1.6),   # golden hour: low warm sun against a cool sky fill, long shadows, first lit windows
    'night':    dict(az=200, el=38, energy=.55, col='#9fb6e0', angle=1.0, flat='#3a4a6a', flatk=1.4, exposure=1.0, glow=4.5),  # moonlight, every hearth lit
    'overcast': dict(az=K.SUN_AZ, el=55, energy=.9, col='#eef0f2', angle=40, flat='#b8bcc0', flatk=2.6, exposure=.1, glow=0),  # Westmark sea weather: soft, shadowless
}
LIGHTS = [l for l in str(ARGS.get('light', 'day')).split(',') if l]
for _l in LIGHTS:
    if _l not in LIGHT_SETS: raise SystemExit('unknown light set ' + _l)
LIGHT = LIGHTS[0]   # the set being rendered (main() loops over LIGHTS)
lin = K.lin

# ================================================================ node helpers
class NT:
    def __init__(self, m):
        m.use_nodes = True; self.nt = m.node_tree; self.N = self.nt.nodes; self.L = self.nt.links
        self.bsdf = self.N['Principled BSDF']; self.out = self.N['Material Output']
    def n(self, t, **inputs):
        node = self.N.new(t)
        for k, v in inputs.items():
            if k.startswith('_'): setattr(node, k[1:], v)
            else:
                sock = node.inputs[k] if not isinstance(k, int) else node.inputs[k]
                if hasattr(v, 'is_output') or hasattr(v, 'links'): self.L.new(v, sock)
                else: sock.default_value = v
        return node
    def link(self, a, b): self.L.new(a, b)
    def math(self, op, a, b=None, clamp=False):
        m = self.N.new('ShaderNodeMath'); m.operation = op; m.use_clamp = clamp
        for i, v in enumerate((a, b)):
            if v is None: continue
            if hasattr(v, 'links') or hasattr(v, 'is_output'): self.L.new(v, m.inputs[i])
            else: m.inputs[i].default_value = v
        return m.outputs[0]
    def mix(self, fac, a, b, blend='MIX'):
        m = self.N.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = blend; m.clamp_result = True
        for sock, v in ((m.inputs[0], fac), (m.inputs[6], a), (m.inputs[7], b)):
            if hasattr(v, 'links') or hasattr(v, 'is_output'): self.L.new(v, sock)
            else: sock.default_value = v
        return m.outputs[2]
    def ramp(self, fac, stops):
        r = self.N.new('ShaderNodeValToRGB'); el = r.color_ramp.elements
        while len(el) < len(stops): el.new(0)
        for e, (p, c) in zip(el, stops): e.position = p; e.color = lin(c) if isinstance(c, str) else c
        self.L.new(fac, r.inputs['Fac']); return r.outputs['Color']
    def coords(self, mode='wall', scale=(1, 1, 1)):
        tc = self.N.new('ShaderNodeTexCoord')
        if mode == 'xyz': v = tc.outputs['Object']
        else:
            sep = self.N.new('ShaderNodeSeparateXYZ'); self.L.new(tc.outputs['Object'], sep.inputs[0])
            add = self.math('ADD', sep.outputs[0], sep.outputs[1])
            comb = self.N.new('ShaderNodeCombineXYZ'); self.L.new(add, comb.inputs[0]); self.L.new(sep.outputs[2], comb.inputs[1]); self.L.new(sep.outputs[0], comb.inputs[2])
            # horizontal faces (wall tops, sills, flat roofs) take plan coordinates, so courses never streak across them
            ns = self.N.new('ShaderNodeSeparateXYZ'); self.L.new(tc.outputs['Normal'], ns.inputs[0])
            flat = self.math('GREATER_THAN', self.math('ABSOLUTE', ns.outputs[2]), .7)
            mx = self.N.new('ShaderNodeMix'); mx.data_type = 'VECTOR'; self.L.new(flat, mx.inputs[0]); self.L.new(comb.outputs[0], mx.inputs[4]); self.L.new(tc.outputs['Object'], mx.inputs[5])
            v = mx.outputs[1]
        if scale != (1, 1, 1):
            mp = self.N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = scale; self.L.new(v, mp.inputs['Vector']); v = mp.outputs[0]
        return v
    def z(self):
        tc = self.N.new('ShaderNodeTexCoord'); sep = self.N.new('ShaderNodeSeparateXYZ'); self.L.new(tc.outputs['Object'], sep.inputs[0]); return sep.outputs[2]
    def noise(self, v, scale, detail=4, rough=.55, out='Fac'):
        n = self.N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
        self.L.new(v, n.inputs['Vector']); return n.outputs[out]
    def finish(self, color, height=None, rough=.85, bump=.5, dist=.03, bevel=.02, spec=.3, alpha=None, emit=None, trans=None):
        b = self.bsdf; self.link(color, b.inputs['Base Color']) if not isinstance(color, tuple) else setattr(b.inputs['Base Color'], 'default_value', color)
        if isinstance(rough, (int, float)): b.inputs['Roughness'].default_value = rough
        else: self.link(rough, b.inputs['Roughness'])
        try: b.inputs['Specular IOR Level'].default_value = spec
        except KeyError: pass
        normal = None
        if bevel:
            bv = self.N.new('ShaderNodeBevel'); bv.samples = 6; bv.inputs['Radius'].default_value = bevel; normal = bv.outputs['Normal']
        if height is not None:
            bp = self.N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = dist
            self.link(height, bp.inputs['Height'])
            if normal is not None: self.link(normal, bp.inputs['Normal'])
            normal = bp.outputs['Normal']
        if normal is not None: self.link(normal, b.inputs['Normal'])
        if alpha is not None: self.link(alpha, b.inputs['Alpha'])
        if emit: b.inputs['Emission Color'].default_value = lin(emit[0]); b.inputs['Emission Strength'].default_value = emit[1]
        if trans:
            try: b.inputs['Subsurface Weight'].default_value = 0
            except KeyError: pass
            tb = self.N.new('ShaderNodeBsdfTranslucent'); self.link(color, tb.inputs['Color']) if not isinstance(color, tuple) else None
            mx = self.N.new('ShaderNodeMixShader'); mx.inputs[0].default_value = trans
            self.link(b.outputs[0], mx.inputs[1]); self.link(tb.outputs[0], mx.inputs[2])
            if alpha is not None:  # keep cut-out leaves transparent through the mix
                tr = self.N.new('ShaderNodeBsdfTransparent'); m2 = self.N.new('ShaderNodeMixShader'); self.link(alpha, m2.inputs[0]); self.link(tr.outputs[0], m2.inputs[1]); self.link(mx.outputs[0], m2.inputs[2]); self.link(m2.outputs[0], self.out.inputs['Surface'])
            else: self.link(mx.outputs[0], self.out.inputs['Surface'])

def shade(h, k):
    c = lin(h); return (min(1, c[0] * k), min(1, c[1] * k), min(1, c[2] * k), 1)

MATS = {}
def material(name, build):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); t = NT(m); build(t); MATS[name] = m; return m

def granite(name, base, coursed=False, wash=None, lichen=.35, grime=.3):
    """Granite walling: rubble (Voronoi stones) or coursed ashlar (brick), optionally under worn whitewash."""
    def b(t):
        if coursed:
            v = t.coords('wall')
            br = t.n('ShaderNodeTexBrick', Vector=v, Scale=1.0, **{'Mortar Size': .018, 'Mortar Smooth': .5, 'Brick Width': .62, 'Row Height': .31, 'Bias': 0}); br.offset = .5; br.squash_frequency = 2
            br.inputs['Color1'].default_value = shade(base, 1.16); br.inputs['Color2'].default_value = shade(base, .66); br.inputs['Mortar'].default_value = (0, 0, 0, 1)
            stone_col = br.outputs['Color']; mask = t.math('SUBTRACT', 1.0, br.outputs['Fac'])
        else:
            v = t.coords('wall', (2.4, 3.6, 2.4))
            vo = t.n('ShaderNodeTexVoronoi', Vector=v, Scale=1.0, Randomness=.85, _feature='DISTANCE_TO_EDGE')
            mask = t.math('MINIMUM', t.math('MULTIPLY', vo.outputs['Distance'], 14.0), 1.0)  # 1 on stone, 0 in the joints
            vc = t.n('ShaderNodeTexVoronoi', Vector=v, Scale=1.0, Randomness=.85)
            sep = t.n('ShaderNodeSeparateColor', Color=vc.outputs['Color'])
            stone_col = t.ramp(sep.outputs[0], [(0, shade(base, .6)), (.3, shade(base, .85)), (.55, shade('#948c80', 1.0)), (.8, shade('#76787a', .9)), (1, shade(base, 1.24))])
        speck = t.noise(t.coords('xyz'), 90, 2, .7)
        broad = t.ramp(t.noise(t.coords('xyz'), .35, 3), [(.3, (.76, .76, .76, 1)), (.7, (1.12, 1.11, 1.09, 1))])  # building-scale weathering bands
        stone = t.mix(.5, stone_col, t.ramp(speck, [(.35, (.78, .78, .78, 1)), (.65, (1.12, 1.12, 1.12, 1))]), 'MULTIPLY')
        stone = t.mix(.8, stone, broad, 'MULTIPLY')
        mortar_col = shade('#7e776a', .8)
        col = t.mix(mask, mortar_col, stone)
        # lichen and grime
        lz = t.noise(t.coords('xyz'), 2.2, 6, .6)
        lich = t.math('MULTIPLY', t.math('GREATER_THAN', lz, 1 - lichen * .55), .55)
        col = t.mix(lich, col, shade('#a8a070', 1.0))
        g = t.math('MULTIPLY', t.math('SUBTRACT', 1.0, t.n('ShaderNodeMapRange', Value=t.z(), **{'From Min': .1, 'From Max': 1.4}).outputs[0]), grime)
        g = t.math('MULTIPLY', g, t.math('ADD', .5, t.noise(t.coords('xyz'), 5, 4)))
        col = t.mix(g, col, shade('#3e4232', 1.0))
        height = t.math('ADD', t.math('POWER', mask, .5), t.math('MULTIPLY', t.noise(t.coords('xyz'), 9, 3), .25 if not coursed else .12))
        if wash:
            # Round 4: edge-led weathering. Large noise islands read as camouflage at game zoom, so the wash now holds on
            # the flat of the wall and wears through only where weather and hands reach: arrises (corners, reveals),
            # the plinth zone and, a little, the tucked shadow under eaves and sills. Flakes are small (fine noise).
            ao_in = t.n('ShaderNodeAmbientOcclusion', Distance=.2); ao_in.inside = True; ao_in.samples = 8
            arris = t.math('SUBTRACT', 1.0, ao_in.outputs['AO'])          # ~.5 on a convex edge, 0 on a flat
            ao_out = t.n('ShaderNodeAmbientOcclusion', Distance=.45); ao_out.samples = 8
            tuck = t.math('SUBTRACT', 1.0, ao_out.outputs['AO'])          # concave: under eaves, round sills
            flake = t.noise(t.coords('xyz'), 9, 8, .72)                    # fine flake shapes
            drift = t.math('MULTIPLY', t.math('SUBTRACT', t.noise(t.coords('xyz'), .9, 2), .5), .18)  # gentle wall-scale variation, no islands
            low = t.n('ShaderNodeMapRange', Value=t.z(), **{'From Min': 0, 'From Max': 1.1, 'To Min': .42, 'To Max': 0}).outputs[0]
            wear = t.math('ADD', t.math('ADD', t.math('MULTIPLY', arris, 1.05), low), t.math('ADD', t.math('MULTIPLY', tuck, .18), drift))
            worn = t.math('GREATER_THAN', t.math('ADD', flake, wear), .98)  # 1 where the wash has flaked off
            wcol = t.mix(t.math('MULTIPLY', t.noise(t.coords('xyz'), 4, 5), .1), shade(wash, 1.0), shade(wash, .9))
            # rising damp: a soft band at the foot of the wall, not blotches
            damp = t.math('MULTIPLY', t.n('ShaderNodeMapRange', Value=t.z(), **{'From Min': .15, 'From Max': 1.0, 'To Min': .5, 'To Max': 0}).outputs[0], t.math('ADD', .75, t.math('MULTIPLY', t.noise(t.coords('xyz'), 3, 6), .3)))
            wcol = t.mix(damp, wcol, shade('#8e8a78', 1.0))
            wcol = t.mix(t.math('MULTIPLY', tuck, .6), wcol, shade('#7e7a6a', 1.0))   # grime collects in the tucks
            soot = t.math('MULTIPLY', t.math('GREATER_THAN', t.noise(t.coords('wall', (3, .5, 3)), 1.2, 4), .58), .22)   # long weather stains down the wall
            wcol = t.mix(soot, wcol, shade('#8a8572', 1.0))
            streak = t.math('MULTIPLY', t.math('GREATER_THAN', t.noise(t.coords('wall', (14, .6, 14)), 1, 3), .62), .25)
            wcol = t.mix(streak, wcol, shade('#9c9a8e', 1.0))
            col = t.mix(worn, wcol, col)
            height = t.math('MULTIPLY', height, t.math('ADD', .6, t.math('MULTIPLY', worn, .4)))
        t.finish(col, height, rough=.88, bump=.75 if not wash else .55, dist=.04, bevel=.03)
    return material(name, b)

def oak(name, base='#4a3a2c', silver=.35):
    def b(t):
        v = t.coords('xyz', (1, 1, 1))
        wv = t.n('ShaderNodeTexWave', Vector=v, Scale=6.0, Distortion=6.0, Detail=4.0, **{'Detail Scale': 2.0}); wv.wave_type = 'BANDS'; wv.bands_direction = 'Z'
        grain = t.ramp(wv.outputs['Fac'], [(0, shade(base, .7)), (.5, shade(base, 1.0)), (1, shade(base, 1.25))])
        sil = t.math('MULTIPLY', t.noise(v, 3, 5), silver)
        col = t.mix(sil, grain, shade('#8a8478', 1.0))
        h = t.math('ADD', wv.outputs['Fac'], t.math('MULTIPLY', t.noise(t.coords('xyz', (1, 1, 6)), 30, 3), .5))
        t.finish(col, h, rough=.8, bump=.35, dist=.01, bevel=.025)
    return material(name, b)

def plain_hd(name, col, rough=.8, var=.12, scale=6, bump=.2, emit=None, bevel=.015):
    def b(t):
        n = t.noise(t.coords('xyz'), scale, 6)
        c = t.ramp(n, [(.3, shade(col, 1 - var)), (.7, shade(col, 1 + var * .6))])
        t.finish(c, t.noise(t.coords('xyz'), scale * 6, 3), rough=rough, bump=bump, dist=.01, bevel=bevel, emit=emit)
    return material(name, b)

def slate_mat(name, base):
    def b(t):
        geo = t.N.new('ShaderNodeNewGeometry')
        rnd = geo.outputs['Random Per Island']
        c = t.ramp(rnd, [(0, shade('#36393d', 1.0)), (.35, shade('#43474c', 1.0)), (.65, shade('#4e5156', 1.0)), (.85, shade('#55534f', 1.0)), (1, shade('#62615c', 1.0))])  # natural blue-grey slate, low saturation
        lz = t.noise(t.coords('xyz'), 3.0, 6, .62)
        spots = t.math('MULTIPLY', t.math('GREATER_THAN', t.math('ADD', lz, t.math('MULTIPLY', t.noise(t.coords('xyz'), 40, 2), .3)), .86), .55)
        c = t.mix(spots, c, shade('#9a9270', 1.0))                     # sparse lichen rosettes
        moss = t.math('MULTIPLY', t.math('GREATER_THAN', t.noise(t.coords('xyz'), 3, 5), .66), .6)
        c = t.mix(moss, c, shade('#4c5a30', 1.0))
        t.finish(c, t.noise(t.coords('xyz'), 40, 3), rough=t.math('ADD', .45, t.math('MULTIPLY', rnd, .25)), bump=.15, dist=.005, bevel=.006)
    return material(name, b)

def thatch_mat(name, base):
    def b(t):
        v = t.coords('wall', (1, 1, 1))
        wv = t.n('ShaderNodeTexWave', Vector=v, Scale=38.0, Distortion=9.0, Detail=6.0, **{'Detail Scale': 3.0}); wv.wave_type = 'BANDS'; wv.bands_direction = 'X'
        c = t.ramp(wv.outputs['Fac'], [(0, shade(base, .3)), (.4, shade(base, .7)), (.75, shade(base, .92)), (1, shade('#c8b890', 1.0))])
        geo = t.N.new('ShaderNodeNewGeometry')
        c = t.mix(.6, c, t.ramp(geo.outputs['Random Per Island'], [(0, (.72, .72, .72, 1)), (1, (1.1, 1.08, 1.04, 1))]), 'MULTIPLY')  # bundle-to-bundle variation
        age = t.noise(t.coords('xyz'), 1.2, 5)
        c = t.mix(t.math('MULTIPLY', age, .55), c, shade('#6a6450', 1.0))
        moss = t.math('MULTIPLY', t.math('GREATER_THAN', t.noise(t.coords('xyz'), 2.5, 6), .64), .5)
        c = t.mix(moss, c, shade('#4e5a30', 1.0))
        t.finish(c, wv.outputs['Fac'], rough=.95, bump=.9, dist=.05, bevel=.06)
    return material(name, b)

def glass_mat(name, glow=0.0):
    """Leaded diamond glazing. glow > 0 (evening / night sets): warm hearth light behind roughly two panes in three,
    chosen by a coarse world-space noise so a window is lit or dark as a whole, not per pane."""
    def b(t):
        tc = t.N.new('ShaderNodeTexCoord'); sep = t.n('ShaderNodeSeparateXYZ', Vector=tc.outputs['Object'])
        u = t.math('ADD', sep.outputs[0], sep.outputs[1]); z = sep.outputs[2]
        a = t.math('MULTIPLY', t.math('ADD', u, z), 7.0); bb = t.math('MULTIPLY', t.math('SUBTRACT', u, z), 7.0)   # diamond lattice (45 degrees)
        la = t.math('LESS_THAN', t.math('ABSOLUTE', t.math('SUBTRACT', t.math('FRACT', a), .5)), .06)
        lb = t.math('LESS_THAN', t.math('ABSOLUTE', t.math('SUBTRACT', t.math('FRACT', bb), .5)), .06)
        lead = t.math('MAXIMUM', la, lb)
        pane = t.ramp(t.noise(tc.outputs['Object'], 18, 2), [(0, shade('#2a3a40', .8)), (1, shade('#4a5e66', 1.1))])
        c = t.mix(lead, pane, shade('#28282a', 1.0))
        t.finish(c, lead, rough=t.math('ADD', .08, t.math('MULTIPLY', lead, .6)), bump=.3, dist=.005, bevel=0, spec=.6)
        if glow:
            wp = t.N.new('ShaderNodeTexCoord').outputs['Object']   # object space = the sprite's own plan, stable per sprite
            cell = t.n('ShaderNodeVectorMath', _operation='DIVIDE'); t.link(wp, cell.inputs[0]); cell.inputs[1].default_value = (3.0, 3.0, 2.6)   # a room: 3 m bays, one storey
            fl = t.n('ShaderNodeVectorMath', _operation='FLOOR'); t.link(cell.outputs[0], fl.inputs[0])
            wn_ = t.N.new('ShaderNodeTexWhiteNoise'); wn_.noise_dimensions = '3D'; t.link(fl.outputs[0], wn_.inputs['Vector'])
            on = t.math('GREATER_THAN', wn_.outputs['Value'], .34)   # each room's light is on or off as a whole
            k = t.math('MULTIPLY', t.math('MULTIPLY', on, t.math('SUBTRACT', 1.0, lead)), glow)
            t.bsdf.inputs['Emission Color'].default_value = lin('#ffb25a'); t.link(k, t.bsdf.inputs['Emission Strength'])
    return material(name, b)

def snow_mat():
    def b(t):
        c = t.ramp(t.noise(t.coords('xyz'), 6, 4), [(.3, shade('#dfe6ee', 1.0)), (.7, shade('#f6f9fc', 1.0))])
        t.finish(c, t.noise(t.coords('xyz'), 14, 6), rough=.6, bump=.25, dist=.02, bevel=.03)
    return material('hd-snow', b)

# ================================================================ procedural foliage textures (in memory only)
TEX = {}
def foliage_image(kind, seed=1, size=256):
    key = kind + str(seed)
    if key in TEX: return TEX[key]
    R = np.random.default_rng(seed); H = W = size
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32) / size
    alpha = np.zeros((H, W), np.float32); shadev = np.zeros((H, W), np.float32)
    if kind == 'leaves':
        for i in range(70):  # overlapping leaf ellipses, densest at the cluster centre
            cx, cy = np.clip(R.normal(.5, .2, 2), .08, .92); ang = R.uniform(0, np.pi); a, b = R.uniform(.035, .06), R.uniform(.015, .028)
            dx, dy = xx - cx, yy - cy; u = dx * np.cos(ang) + dy * np.sin(ang); v = -dx * np.sin(ang) + dy * np.cos(ang)
            m = (u / a) ** 2 + (v / b) ** 2 < 1
            alpha[m] = 1; shadev[m] = R.uniform(.55, 1.0) * (1 - .4 * np.clip(np.abs(v[m]) / b, 0, 1))
    elif kind == 'needles':
        for i in range(700):
            x0 = R.uniform(.1, .9); y0 = R.uniform(.05, .95); ang = R.uniform(-.9, .9) + np.pi / 2; L = R.uniform(.05, .12)
            t = np.linspace(0, 1, 24)
            for s in t:
                x, y = int((x0 + np.cos(ang) * L * s) * W) % W, int((y0 + np.sin(ang) * L * s * .5) * H) % H
                alpha[y, x] = 1; shadev[y, x] = R.uniform(.5, 1)
        from_ = alpha.copy(); alpha = np.maximum(alpha, np.roll(from_, 1, 1)); shadev = np.maximum(shadev, np.roll(shadev, 1, 1))
    elif kind in ('gorse', 'grass', 'pinks'):
        n = 90 if kind != 'pinks' else 40
        for i in range(n):  # blades / spines from the bottom
            x0 = R.uniform(.05, .95); h = R.uniform(.4, .95); lean = R.normal(0, .12)
            for s in np.linspace(0, 1, 40):
                x, y = int((x0 + lean * s * s) * W) % W, int((1 - s * h) * (H - 1))
                w = max(1, int((1 - s) * (3 if kind == 'grass' else 2)))
                alpha[y, max(0, x - w):x + w] = 1; shadev[y, max(0, x - w):x + w] = .5 + .5 * s
        if kind in ('gorse', 'pinks'):
            for i in range(55 if kind == 'gorse' else 26):
                cx, cy = R.uniform(.1, .9), R.uniform(.1, .65); r = R.uniform(.015, .03) * (1.8 if kind == 'pinks' else 1)
                m = (xx - cx) ** 2 + (yy - cy) ** 2 < r * r; alpha[m] = 1; shadev[m] = 2.0  # >1 marks flowers
    img = bpy.data.images.new('fol-' + key, W, H, alpha=True)
    px = np.zeros((H, W, 4), np.float32); px[..., 0] = np.clip(shadev, 0, 1); px[..., 1] = (shadev > 1.5).astype(np.float32); px[..., 2] = 0; px[..., 3] = alpha
    img.pixels = px[::-1].ravel(); img.alpha_mode = 'STRAIGHT'
    TEX[key] = img; return img

def foliage_mat(name, kind, cols, flower=None, seed=1):
    def b(t):
        tex = t.N.new('ShaderNodeTexImage'); tex.image = foliage_image(kind, seed); tex.interpolation = 'Linear'
        uv = t.N.new('ShaderNodeUVMap'); t.link(uv.outputs[0], tex.inputs['Vector'])
        sep = t.n('ShaderNodeSeparateColor', Color=tex.outputs['Color'])
        geo = t.N.new('ShaderNodeNewGeometry')
        c = t.ramp(geo.outputs['Random Per Island'], [(i / max(1, len(cols) - 1), shade(h, 1.0)) for i, h in enumerate(cols)])
        c = t.mix(.85, c, t.ramp(sep.outputs[0], [(0, (.45, .45, .45, 1)), (1, (1.05, 1.05, 1.05, 1))]), 'MULTIPLY')
        if flower: c = t.mix(sep.outputs[1], c, shade(flower, 1.0))
        t.finish(c, None, rough=.7, bevel=0, alpha=tex.outputs['Alpha'], trans=.3)
    m = material(name, b)
    try: m.blend_method = 'HASHED'
    except Exception: pass
    return m

# ================================================================ HD geometry: slates, foliage cards, dressing
def lay_slates(k, roof_mat, e0, e1, r0, r1, seed, length=.42, expo=.17, width=(.22, .34), lift=.024):
    e0, e1, r0, r1 = map(Vector, (e0, e1, r0, r1))
    a = (e1 - e0); A = a.length; a.normalize()
    up = (r0 - e0); up = up - a * up.dot(a); Hh = up.length
    if Hh < .2 or A < .2: return
    up.normalize(); n = a.cross(up)
    if n.z < 0: n = -n
    s_r0, s_r1 = (r0 - e0).dot(a), (r1 - e0).dot(a)
    R = random.Random(seed); b = k.bm(roof_mat, 'slates'); rows = int(Hh / expo) + 1
    for i in range(rows):
        t0 = i * expo; tm = min(Hh, t0 + expo * .5); f = tm / Hh
        left, right = s_r0 * f, A + (s_r1 - A) * f
        s = left - R.random() * .2
        while s < right:
            w = R.uniform(*width); s0, s1 = max(s, left), min(s + w, right)
            if s1 - s0 > .05:
                tl = min(Hh, t0 + length) - t0; jit = lambda: (R.random() - .5) * .018
                base = e0 + up * t0 + n * (.012 + lift)
                q = [base + a * (s0 + .006) + up * jit() + a * jit(), base + a * (s1 - .006) + up * jit() + a * jit(),
                     e0 + up * (t0 + tl) + a * (s1 - .006) + n * .012, e0 + up * (t0 + tl) + a * (s0 + .006) + n * .012]
                lip = [q[0] - n * .016, q[1] - n * .016]
                vs = [b.verts.new(p) for p in q + lip]
                for face in ((vs[0], vs[1], vs[2], vs[3]), (vs[4], vs[5], vs[1], vs[0])):
                    try: b.faces.new(face)
                    except ValueError: pass
            s += w + R.uniform(.004, .012)

def card(k, m, c, size, normal, rot, layer='base', stretch=1.0):
    """A foliage card (UV-mapped quad) centred at c, facing roughly `normal`."""
    n = Vector(normal).normalized(); t = n.cross(Vector((0, 0, 1)) if abs(n.z) < .95 else Vector((1, 0, 0))).normalized(); u = n.cross(t)
    ca, sa = math.cos(rot), math.sin(rot); t, u = t * ca + u * sa, -t * sa + u * ca
    h = size / 2; c = Vector(c); u = u * stretch
    pts = [c - t * h - u * h, c + t * h - u * h, c + t * h + u * h, c - t * h + u * h]
    b = k.bm(m, layer); uvl = b.loops.layers.uv.verify(); vs = [b.verts.new(p) for p in pts]
    f = b.faces.new(vs)
    for loop, uv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): loop[uvl].uv = uv

def tapered(k, m, p0, p1, r0, r1, n=7, layer='base'):
    p0, p1 = Vector(p0), Vector(p1); ax = (p1 - p0).normalized()
    a = ax.cross(Vector((0, 0, 1)) if abs(ax.z) < .9 else Vector((1, 0, 0))).normalized(); bv = ax.cross(a)
    ring = lambda p, r: [tuple(p + (a * math.cos(2 * math.pi * i / n) + bv * math.sin(2 * math.pi * i / n)) * r) for i in range(n)]
    v = ring(p0, r0) + ring(p1, r1)
    k.poly(m, v, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n, 2 * n))], layer, smooth=True)

LEAVES = {'summer': ['#2e4a22', '#3e5e2a', '#4f6e30', '#5e7a36'], 'autumn': ['#8a4a1e', '#b06a24', '#c89a3a', '#7a5a22'], 'spring': ['#4a7230', '#62883a', '#7a9a44']}
def hd_tree(k, st, species, variant, season):
    R = random.Random(zlib.crc32((species + ':' + str(variant)).encode()))
    bark = oak('hd-bark-' + species, '#e2ded2' if species == 'birch' else '#4a3e32', .15 if species != 'birch' else 0)
    snow = st.snow
    if species == 'pine':
        h = 9.0 + R.random() * 2.5
        tapered(k, bark, (0, 0, 0), (0, 0, h), .26, .05)
        needles = foliage_mat('hd-needles', 'needles', ['#1e3a26', '#26442c', '#2e4c30', '#385a38'], seed=7)
        whorls = 14
        for i in range(whorls):
            f = i / whorls; z = 1.8 + (h - 1.8) * f; L = (2.3 - 2.0 * f) * (.85 + R.random() * .3)
            for j in range(5 + int((1 - f) * 3)):
                a = j / (5 + int((1 - f) * 3)) * 6.28 + R.random() * .5 + i
                tip = Vector((math.cos(a) * L, math.sin(a) * L, z - L * .35))
                tapered(k, bark, (0, 0, z), tip, .05 * (1 - f) + .015, .01, n=4)
                for c in range(6):
                    s = (c + .5) / 6; p = Vector((0, 0, z)).lerp(tip, s) + Vector((0, 0, .1))
                    for q in range(2): card(k, needles, p + Vector(((R.random() - .5) * .3, (R.random() - .5) * .3, q * .12)), 1.5 * (1.15 - s * .4) * (1.1 - f * .4), (R.random() - .5, R.random() - .5, 1.2), a + R.random(), stretch=.75)
                    if season == 'winter' and c % 2 and R.random() < .6: k.blob(snow, p + Vector((0, 0, .2)), .24 * (1.1 - s * .5), R.random() * 1e6, sub=2, sz=.28, layer='snow')
        return h
    if species == 'gorse':
        g = foliage_mat('hd-gorse' + ('-w' if season == 'winter' else ''), 'gorse', ['#2a4422', '#34502a', '#3e5a2e'], None if season == 'winter' else '#e8c22a', seed=3)
        for i in range(70):
            p = Vector(((R.random() - .5) * 1.9, (R.random() - .5) * 1.7, .1 + R.random() * .95))
            card(k, g, p, .7 + R.random() * .35, ((R.random() - .5) * 2, (R.random() - .5) * 2, .4), R.random() * 6.28)
        if season == 'winter':
            for i in range(9): k.blob(snow, ((R.random() - .5) * 1.3, (R.random() - .5) * 1.1, .95 + R.random() * .1), .26, R.random() * 1e6, sub=2, sz=.25, layer='snow')
        return 1.3
    small = species == 'apple'; birch = species == 'birch'
    h = 1.9 if small else (4.0 if birch else 2.4 + R.random() * .6)
    tapered(k, bark, (0, 0, 0), (0, 0, h), .12 if birch else (.2 if small else .32), .14 if not birch else .08)
    tips = []
    def branch(p, d, L, r, depth):
        e = Vector(p) + d * L; tapered(k, bark, p, e, r, r * .62, n=5)
        if depth == 0: tips.append((e, d)); return
        for j in range(2 + (depth > 1)):
            a = R.random() * 6.28; nd = (d + Vector((math.cos(a) * .75, math.sin(a) * .75, .35 if not birch else -.05))).normalized()
            branch(e, nd, L * (.66 + R.random() * .12), r * .62, depth - 1)
    nb = 4 if small else 5
    for i in range(nb):
        a = i / nb * 6.28 + R.random(); d = Vector((math.cos(a) * .7, math.sin(a) * .7, .75)).normalized()
        branch((0, 0, h * (.75 + R.random() * .25)), d, (1.1 if small else 1.9) * (1.1 if birch else 1), .14 if not small else .09, 3)
    if season == 'winter':
        for (e, d) in tips:
            if R.random() < .45: tapered(k, snow, e - d * .35 + Vector((0, 0, .04)), e + Vector((0, 0, .04)), .03, .01, n=4, layer='snow')
        return max(e.z for e, _ in tips) + .2
    cols = LEAVES.get(season, LEAVES['summer'])
    if birch: cols = ['#5a7a30', '#6e8e3a', '#86a24a'] if season != 'autumn' else ['#c8a02a', '#d8b43a', '#b08a22']
    leaves = foliage_mat('hd-leaves-' + species + '-' + season, 'leaves', cols, '#b8302a' if small and season != 'winter' else None, seed=11 if not birch else 12)
    for (e, d) in tips:
        for c in range(6 if not small else 5):
            p = e + Vector(((R.random() - .5) * .9, (R.random() - .5) * .9, (R.random() - .3) * .8))
            card(k, leaves, p, (1.05 if not small else .85) * (.8 + R.random() * .45), (d.x + (R.random() - .5), d.y + (R.random() - .5), d.z + .6), R.random() * 6.28)
    return max(e.z for e, _ in tips) + .7

# ---------------------------------------------------------------- dressing on top of kit.py recipes
def sea_pinks(k, p, n=7, seed=1):
    m = foliage_mat('hd-pinks', 'pinks', ['#3e5a2e', '#4a6634'], '#e07aa8', seed=5)
    R = random.Random(seed)
    for i in range(n): card(k, m, Vector(p) + Vector(((R.random() - .5) * .5, (R.random() - .5) * .3, .12)), .32, ((R.random() - .5), -1, .6), R.random() * .6 - .3)

def grass_tufts(k, pts, seed=2, season='summer'):
    m = foliage_mat('hd-grass-' + season, 'grass', ['#56602f', '#666c38', '#7e7a46', '#958a58'] if season != 'winter' else ['#8a8a6a', '#9a967a'], seed=9)  # olive with straw tips
    R = random.Random(seed)
    for p in pts:
        for i in range(3): card(k, m, Vector(p) + Vector(((R.random() - .5) * .3, (R.random() - .5) * .3, .2)), .45, (R.random() - .5, R.random() - .5, .25), R.random() * 6.28)

def creel(k, st, x, y):
    m = K.mat('hd-wicker', '#7a5a34', 'thatch', .95, scale=9)
    k.cyl(m, (x, y), .3, 0, .42, n=12, r1=.24); k.cyl(st.timber, (x, y), .25, .42, .46, n=12)

def crate(k, st, x, y, z=0, s=.55):
    for i in range(4): k.box(st.plank, x - s / 2, y - s / 2, z + i * s / 4 + .01, x + s / 2, y + s / 2, z + (i + 1) * s / 4 - .01)
    for dx in (-1, 1):
        for dy in (-1, 1): k.box(st.timber, x + dx * s / 2 - .04, y + dy * s / 2 - .04, z, x + dx * s / 2 + .04, y + dy * s / 2 + .04, z + s)

def washing_line(k, st, p0, p1, seed=3):
    R = random.Random(seed); cols = ['#e8e4d8', '#8a3a2a', '#3a5a7a', '#c8b88a', '#f0eee6']
    for p in (p0, p1): k.box(st.timber, p[0] - .05, p[1] - .05, 0, p[0] + .05, p[1] + .05, 2.1)
    k.obox(K.mat('rope', '#a08a5a', 'plain', .9), (p0[0], p0[1], 2.0), (p1[0], p1[1], 2.0), .02, .02)
    d = Vector((p1[0] - p0[0], p1[1] - p0[1], 0)); L = d.length; d.normalize()
    s = .3
    while s < L - .5:
        w = R.uniform(.35, .7); c = Vector((p0[0], p0[1], 2.0)) + d * (s + w / 2); hgt = R.uniform(.5, .9)
        cm = plain_hd('hd-cloth' + cols[int(R.random() * len(cols))], cols[int(R.random() * len(cols))], .95, scale=12, bevel=0)
        nrm = d.cross(Vector((0, 0, 1)))
        a, b_ = c - d * w / 2, c + d * w / 2
        k.poly(cm, [tuple(a), tuple(b_), tuple(b_ - Vector((0, 0, hgt)) + nrm * .03), tuple(a - Vector((0, 0, hgt * .95)) - nrm * .03)], [(0, 1, 2, 3)])
        s += w + R.uniform(.1, .3)

def dry_wall(k, st, pts, h=.9, seed=4):
    R = random.Random(seed); m = st.rubble
    for a, b in zip(pts, pts[1:]):
        k.obox(m, (a[0], a[1], h / 2), (b[0], b[1], h / 2), .5, h)
        n = int(Vector((b[0] - a[0], b[1] - a[1], 0)).length / .35)
        for i in range(n):  # coping stones on edge
            t = (i + .5) / n; x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
            k.blob(m, (x, y, h + .08), .17 + R.random() * .05, R.random() * 1e6, sub=1, jit=.25, sz=.8)

def ivy(k, st, face, rect, u0, u1, z1, seed=6):
    m = foliage_mat('hd-ivy', 'leaves', ['#1e3a1c', '#264a22', '#2e5226'], seed=13)
    R = random.Random(seed)
    for i in range(int((u1 - u0) * z1 * 9)):
        u = R.uniform(u0, u1); z = z1 * (1 - R.random() ** 1.6)
        if abs(u - (u0 + u1) / 2) / ((u1 - u0) / 2) > (1.1 - z / z1 * .7): continue
        p = K.face_pt(face, u, z, .08, rect); nrm = (0, -1, .2) if face == 'S' else (1, 0, .2)
        card(k, m, p, .45 + R.random() * .2, nrm, R.random() * 6.28)

def outside_stair(k, st, face, rect, u0, u1, ztop):
    steps = int(ztop / .2)
    for i in range(steps):
        u = u0 + (u1 - u0) * (i + 1) / steps
        a = K.face_pt(face, min(u0, u), 0, 0, rect); b = K.face_pt(face, u, (i + 1) * .2, .95, rect)
        k.box(st.rubble, a[0], a[1], a[2], b[0], b[1], b[2])

def dormer(k, st, x, y0, zb, w=1.2, h=1.2, roofm=None):
    """Gabled dormer on a south-facing slope, front face at y0."""
    k.box(st.whitewash, x - w / 2, y0, zb, x + w / 2, y0 + 1.4, zb + h)
    K.window(k, st, 'S', (x - w / 2, y0, x + w / 2, y0 + 1.4), x, zb + .25, .6, .7)
    K.gable_roof(k, st, (x - w / 2, y0, x + w / 2, y0 + 1.4), zb + h, .9, 'y', roof='slate', gable_finish='whitewash', over=.15, gable_over=.12)

def hd_chimney(k, st, x, y, z0, ztop, w=.75, d=.6, m=None):
    m = m or st.stone
    k.box(m, x - w / 2, y - d / 2, z0, x + w / 2, y + d / 2, ztop)
    k.box(st.rubble, x - w / 2 - .07, y - d / 2 - .07, ztop - .3, x + w / 2 + .07, y + d / 2 + .07, ztop - .14)  # drip course
    lead = plain_hd('hd-lead', '#5a5e62', .5, scale=8)
    zl = max(z0, ztop - 2.6)
    k.box(lead, x - w / 2 - .05, y - d / 2 - .05, zl, x + w / 2 + .05, y + d / 2 + .05, zl + .22)  # flashing apron
    pot = plain_hd('hd-pot', '#9a5a3e', .75, scale=10)
    for dx in ((0,) if w < .7 else (-w / 4, w / 4)):
        k.cyl(pot, (x + dx, y), .11, ztop, ztop + .32, n=10, r1=.1); k.cyl(pot, (x + dx, y), .13, ztop + .3, ztop + .36, n=10)
    k.box(st.snow, x - w / 2 - .05, y - d / 2 - .05, ztop - .14, x + w / 2 + .05, y + d / 2 + .05, ztop - .06, layer='snow')
    k.smoke.append((x, y, ztop + .4))

# ================================================================ style (Westmark HD), wiring kit.py recipes
class HDStyle(K.Style):
    def __init__(self, name):
        super().__init__(name)
        p = K.PAL[name]; self.hd = True
        self.stone = granite(name + ':hd-ashlar', '#8c8984', coursed=True, lichen=.3)
        self.rubble = granite(name + ':hd-rubble', '#8a8580', lichen=.45)
        self.whitewash = granite(name + ':hd-wash', '#8a8580', wash='#b8b1a1', lichen=.3)  # weathered limewash, not paint-white (round 4: aged to a warm grey so it never reads toy-like)
        self.plaster = granite(name + ':hd-plaster', '#8a8478', wash=p['plaster'], lichen=.1)
        self.timber = oak(name + ':hd-oak', p['timber'], .3); self.wood = oak(name + ':hd-wood', '#5e4a36', .25)
        self.plank = oak(name + ':hd-plank', '#6e5a44', .45); self.door = oak(name + ':hd-door', p['door'], .15)
        L = LIGHT_SETS[LIGHT]; self.glass = glass_mat('hd-glass' + ('-' + LIGHT if L['glow'] else ''), L['glow']); self.lit = self.glass
        self.iron = plain_hd('hd-iron', '#2a2826', .45, scale=20, bump=.4)
        self.snow = snow_mat()
        self.trims = [oak(name + ':hd-trim' + str(i), c, .12) for i, c in enumerate(p['trims'])]
        self.roofs = {'slate': plain_hd(name + ':hd-slate-bed', '#2a2e34', .8), 'thatch': thatch_mat(name + ':hd-thatch', p['roof']['thatch']),
                      'tile': plain_hd(name + ':hd-tile', p['roof']['tile'], .7), 'shingle': oak(name + ':hd-shingle', '#6e5c48', .5)}
        self.slate = slate_mat(name + ':hd-slates', p['roof']['slate'])
        self.straw = thatch_mat('hd-straw', '#b4a074'); self.leaf = plain_hd('hd-boxleaf', '#3e5a2a', .8, scale=30, bump=.6)
        self.seed = 0
    def lay_roof(self, k, roof, e0, e1, r0, r1):
        self.seed += 1
        if roof in ('slate', 'shingle', 'tile'): lay_slates(k, self.slate if roof == 'slate' else self.roofs[roof], e0, e1, r0, r1, self.seed, **({} if roof == 'slate' else {'width': (.18, .26), 'expo': .14}))
        elif roof == 'thatch':  # shaggy stepped courses of bundled straw so the thatch reads at game zoom
            lay_slates(k, self.roofs['thatch'], e0, e1, r0, r1, self.seed, length=.55, expo=.24, width=(.35, .7), lift=.07)

K.chimney = hd_chimney  # every recipe gets flashed chimneys with pots

# Conical slate roofs (chapel spire, keep turrets) are laid slate by slate like the pitched roofs.
HD_ST = None
_cyl = K.Kit.cyl
def _slated_cyl(self, m, c, r, z0, z1, n=12, r1=None, layer='base', smooth=True, sy=1.0):
    _cyl(self, m, c, r, z0, z1, n=n, r1=r1, layer=layer, smooth=smooth, sy=sy)
    if HD_ST is not None and layer == 'base' and m is HD_ST.roofs.get('slate') and r1 is not None and r1 < .25 * r and z1 > z0:
        apex = (c[0], c[1], z1)
        for i in range(n):
            a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            e0 = (c[0] + math.cos(a0) * r, c[1] + math.sin(a0) * r * sy, z0); e1 = (c[0] + math.cos(a1) * r, c[1] + math.sin(a1) * r * sy, z0)
            lay_slates(self, HD_ST.slate, e1, e0, apex, apex, 700 + i + int(z0 * 10), width=(.12, .2))
K.Kit.cyl = _slated_cyl
_poly = K.Kit.poly
def _slated_poly(self, m, verts, faces, layer='base', smooth=False):
    _poly(self, m, verts, faces, layer=layer, smooth=smooth)
    if HD_ST is not None and layer == 'base' and m is HD_ST.roofs.get('slate'):
        top = max(range(len(verts)), key=lambda i: verts[i][2])
        for f in faces:  # triangular faces meeting at the apex (spires, pyramid caps)
            if len(f) == 3 and top in f:
                a, b = [verts[i] for i in f if i != top]
                if verts[top][2] - min(a[2], b[2]) > .5: lay_slates(self, HD_ST.slate, a, b, verts[top], verts[top], 800 + f[0] * 7 + f[1], width=(.14, .22))
K.Kit.poly = _slated_poly

def lead_mat():
    """Weathered roofing lead: dull warm grey (it read as a bright blue slab), white carbonate patina streaking toward
    the drains, dark water stains along the rolls, rough rather than glossy."""
    def b(t):
        v = t.coords('xyz'); n = t.noise(v, 1.4, 6, .6); f = t.noise(v, 18, 3, .7)
        col = t.ramp(n, [(.3, '#4e4e4a'), (.55, '#5c5c56'), (.75, '#686760')])
        pat = t.math('MULTIPLY', t.math('GREATER_THAN', t.noise(t.coords('xyz', (1, 6, 1)), 2.5, 4), .6), .55)
        col = t.mix(pat, col, shade('#8e8d84', 1.0))
        stain = t.math('MULTIPLY', t.math('GREATER_THAN', t.noise(v, 3.2, 5), .62), .5)
        col = t.mix(stain, col, shade('#34332f', 1.0))
        col = t.mix(.35, col, t.ramp(f, [(.3, (.85, .85, .85, 1)), (.7, (1.1, 1.1, 1.1, 1))]), 'MULTIPLY')
        t.finish(col, t.math('ADD', t.math('MULTIPLY', n, .4), t.math('MULTIPLY', f, .2)), rough=.72, bump=.25, dist=.02, bevel=.01, spec=.2)
    return material('hd-lead-roof-r4', b)

def hd_keep(k, st, tw, th, v):
    """The keep with a proper lead flat roof behind the parapet (was a bare stone top that streaked), a roof hatch,
    a stair turret cap and slated turret cones."""
    rect, height = K.keep(k, st, tw, th, v)
    x0, y0, x1, y1 = rect; kr = (x0 + 1.0, y0 + 2.4, x1 - 1.0, y1); h = 15.0
    lead = lead_mat()
    k.box(lead, kr[0] + .05, kr[1] + .05, h + .6, kr[2] - .05, kr[3] - .05, h + .66)
    for i in range(1, 6):  # lead rolls (seams)
        x = kr[0] + (kr[2] - kr[0]) * i / 6; k.box(lead, x - .04, kr[1] + .1, h + .66, x + .04, kr[3] - .1, h + .72)
    hx, hy = (kr[0] + kr[2]) / 2 + 1.2, (kr[1] + kr[3]) / 2
    k.box(st.rubble, hx - .6, hy - .5, h + .66, hx + .6, hy + .5, h + .82)   # stone kerb round the hatch
    k.box(st.wood, hx - .45, hy - .35, h + .82, hx + .45, hy + .35, h + .92)  # weathered oak hatch, not raw plank
    k.box(st.rubble, kr[0] + .6, kr[3] - 1.6, h + .66, kr[0] + 1.6, kr[3] - .6, h + 2.4)        # stair head
    K.gable_roof(k, st, (kr[0] + .5, kr[3] - 1.7, kr[0] + 1.7, kr[3] - .5), h + 2.4, .9, 'x', roof='slate', gable_finish='stone', over=.12, gable_over=.1)
    k.box(st.snow, kr[0] + .1, kr[1] + .1, h + .72, kr[2] - .1, kr[3] - .1, h + .82, layer='snow')
    return rect, height

def hd_bush(k, st, season, kind):
    """Leaf-card shrubs (was a cluster of blobs)."""
    R = random.Random(kind); cols = ['#2e4a24', '#3a5a2a', '#4a6a30'] if kind == 'bush' else ['#3e5a2a', '#4e6a32', '#5e7a3a']
    leaves = foliage_mat('hd-' + kind, 'leaves', cols, '#d8c84a' if kind == 'shrub' else None, seed=31 if kind == 'bush' else 32)
    tapered(k, oak('hd-bark-shrub', '#4a3e32', .1), (0, 0, 0), (0, 0, .5), .05, .02, n=5)
    # Round 4: a dense rounded mound (it read as a sparse scatter round a twig): an opaque dark core so no gaps show
    # through, then cards laid on a dome shell facing outward, more and larger toward the lit south-west.
    k.blob(plain_hd('hd-shrub-core', cols[0], .9, var=.2, scale=12, bump=.4), (0, 0, .42), .48, 11 if kind == 'bush' else 12, sub=2, jit=.25, sz=.75)
    for i in range(78 if kind == 'bush' else 60):
        a = R.random() * 6.28; e = math.acos(R.random() * .95); rr = .55 + R.random() * .12
        d = Vector((math.cos(a) * math.sin(e), math.sin(a) * math.sin(e) * .85, math.cos(e)))
        p = Vector((0, 0, .38)) + d * rr
        card(k, leaves, p, .38 + R.random() * .22, (d.x + (R.random() - .5) * .6, d.y + (R.random() - .5) * .6, d.z + .3), R.random() * 6.28)
    k.blob(st.snow, (0, 0, .95), .45, 3, sub=2, sz=.25, layer='snow')
    return 1.1

def hay_mat():
    def b(t):
        v = t.coords('xyz', (16, 16, 1.6)); n = t.noise(v, 3, 6, .7); f = t.noise(t.coords('xyz', (40, 40, 3)), 4, 3, .6)
        col = t.ramp(n, [(.25, '#7e6a42'), (.5, '#b39a62'), (.75, '#d4bd86')])
        col = t.mix(.4, col, t.ramp(f, [(.3, (.75, .75, .72, 1)), (.7, (1.12, 1.1, 1.05, 1))]), 'MULTIPLY')
        old = t.n('ShaderNodeMapRange', Value=t.z(), **{'From Min': 1.3, 'From Max': 2.0}).outputs[0]   # the weathered cap greys
        col = t.mix(t.math('MULTIPLY', old, .55), col, shade('#857b62', 1.0))
        t.finish(col, t.math('ADD', n, t.math('MULTIPLY', f, .5)), rough=.9, bump=.9, dist=.04, bevel=0)
    return material('hd-hay-r4', b)

def hd_haystack(k, st):
    """A rick on a stone staddle base with a thatched cap, rope weights and loose straw cards."""
    straw = hay_mat(); R = random.Random(7)   # round 4: sun-bleached hay with vertical strands, not a smooth brown dome
    k.cyl(st.rubble, (0, 0), .95, 0, .18, n=16)
    prof = [(.18, .82), (.5, .95), (.9, 1.0), (1.25, .97), (1.5, .85), (1.75, .62), (1.95, .32), (2.05, .08)]
    for (za, ra), (zb, rb) in zip(prof, prof[1:]): k.cyl(straw, (0, 0), ra, za, zb, n=20, r1=rb)
    rope = K.mat('rope', '#a08a5a', 'plain', .9)
    for a in range(4):
        aa = a * math.pi / 2 + .4; k.obox(rope, (math.cos(aa) * .2, math.sin(aa) * .2, 1.95), (math.cos(aa) * .95, math.sin(aa) * .95, 1.3), .025, .025)
        k.cyl(st.rubble, (math.cos(aa) * 1.0, math.sin(aa) * 1.0), .07, 1.0, 1.25, n=6)
    g = foliage_mat('hd-loose-straw', 'grass', ['#a89a72', '#b8a67a', '#9a8a62'], seed=41)
    for i in range(140):  # loose straw lying on the surface (no halo): radius follows the profile
        z = .25 + R.random() * 1.7; a = R.random() * 6.28
        rr = next((ra + (rb - ra) * (z - za) / (zb - za) for (za, ra), (zb, rb) in zip(prof, prof[1:]) if za <= z <= zb), .3) * .99
        card(k, g, (math.cos(a) * rr, math.sin(a) * rr, z), .26 + R.random() * .1, (math.cos(a), math.sin(a), .35), R.random() * 6.28)
    for i in range(40):  # straw spilled round the staddle stones
        a = R.random() * 6.28; rr = 1.0 + R.random() * .35
        card(k, g, (math.cos(a) * rr, math.sin(a) * rr, .03), .3, (0, 0, 1), R.random() * 6.28)
    k.cyl(st.snow, (0, 0), 1.0, 1.3, 2.05, n=18, r1=.15, layer='snow')
    return 2.1

def library(k, st, tw, th, v):
    """Juniperwatercross library: a two-storey granite ashlar hall with a round-arched arcade, slate hip roof,
    a lead-capped book-lantern on the ridge and a stepped arched doorway (8x6 footprint, door on the door cell)."""
    rect = K.body_rect(tw, th); x0, y0, x1, y1 = rect; du = K.door_u(tw)
    K.plinth(k, st, rect, .6, st.rubble)
    k.box(st.stone, x0, y0, .6, x1, y1, 7.4)
    k.box(st.rubble, x0 - .08, y0 - .08, 3.7, x1 + .08, y1 + .08, 3.95)       # string course
    k.box(st.rubble, x0 - .12, y0 - .12, 7.2, x1 + .12, y1 + .12, 7.5)        # cornice
    for face, (a, b) in (('S', (x0, x1)), ('E', (y0, y1))):
        n = int((b - a) / 1.7)
        for i in range(n):
            u = a + (b - a) * (i + .5) / n
            if face == 'S' and abs(u - du) < 1.2: continue
            K.window(k, st, face, rect, u, 1.3, .9, 1.7, arched=True)
            K.window(k, st, face, rect, u, 4.5, .8, 1.9, arched=True)
            K.fbox(k, st.rubble, face, rect, u - .55, u + .55, 1.1, 1.3, 0, .12)   # sills
        for u in (a + .15, b - .15): K.fbox(k, st.rubble, face, rect, u - .18, u + .18, .6, 7.2, 0, .1)  # quoins
    K.door(k, st, 'S', rect, du, w=1.5, h=2.6, double=True, arched=True)
    for i in range(3): k.box(st.rubble, du - 1.3 - i * .15, y0 - .3 - i * .3, 0, du + 1.3 + i * .15, y0 - i * .3, .6 - i * .2)
    zr = K.hip_roof(k, st, rect, 7.4, .75, over=.45, roof='slate')
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    k.box(st.timber, cx - .7, cy - .7, zr - .6, cx + .7, cy + .7, zr + .8)
    for f in ('S', 'E'): K.window(k, st, f, (cx - .7, cy - .7, cx + .7, cy + .7), cx if f == 'S' else cy, zr - .3, .7, .8, lit=False)
    k.cyl(plain_hd('hd-lead-cap', '#5e6064', .45), (cx, cy), 1.0, zr + .8, zr + 1.7, n=4, r1=0, smooth=False)
    for x in (x0 + 1.2, x1 - 1.2): K.chimney(k, st, x, cy + .8, 7.4, zr + .4, .7, .7)
    K.lantern(k, st, K.face_pt('S', du + 1.3, 2.6, .25, rect))
    return rect, zr + 1.7

# ---------------------------------------------------------------- Westmark houses: predominantly granite
# Variant traits mirror the game's own building design (settlement-art: design.material, design.roofMat), so a house the
# simulation designed as whitewashed granite under slate always gets a whitewashed-granite sprite, thatch appears only on
# the cottages the simulation thatched (poorer cottages, ~17% of Westmark houses), and timber only on the few merchant
# houses it framed in timber (~3%). See docs/regional-architecture.md and regional-architecture.js.
WESTMARK_HD_HOUSES = [
    ({'material': 'whitewash', 'roof': 'slate'}, dict(storeys=1, finish='whitewash', roof='slate', ridge='x', pitch=1.0, chimney='gable', shutters=True, boxes=False, trim=0, painted_door=True, bench=True)),
    ({'material': 'whitewash', 'roof': 'slate'}, dict(storeys=2, finish='whitewash', roof='slate', ridge='y', pitch=.95, chimney='gable', shutters=True, boxes=True, trim=1, painted_door=True)),
    ({'material': 'stone', 'roof': 'thatch'}, dict(storeys=1, finish='rubble', roof='thatch', ridge='x', pitch=1.1, chimney='gable', shutters=False, annex='lean-to', barrel=True)),
    ({'material': 'timber', 'roof': 'slate'}, dict(storeys=2, finish='stone', upper='timber', roof='slate', ridge='x', pitch=.95, chimney='ridge', shutters=True, trim=2, jetty=True, annex='woodstore')),
    ({'material': 'stone', 'roof': 'slate'}, dict(storeys=1, finish='stone', roof='slate', ridge='y', pitch=1.05, chimney='gable', shutters=True, trim=3, painted_door=True, nets=True)),
    ({'material': 'whitewash', 'roof': 'slate'}, dict(storeys=1, finish='whitewash', roof='slate', ridge='y', pitch=1.05, chimney='ridge', shutters=True, trim=2, painted_door=True, annex='lean-to')),
    ({'material': 'stone', 'roof': 'slate'}, dict(storeys=2, finish='rubble', roof='slate', ridge='x', pitch=.95, chimney='gable', shutters=True, trim=3, boxes=True)),
    ({'material': 'whitewash', 'roof': 'thatch'}, dict(storeys=1, finish='whitewash', roof='thatch', ridge='y', pitch=1.1, chimney='gable', shutters=False, bench=True)),
]


def dress(k, st, kind, variant, rect, tw, th):
    """Building-specific clutter, all inside the footprint."""
    x0, y0, x1, y1 = rect; R = random.Random(zlib.crc32((kind + str(variant)).encode())); du = K.door_u(tw)
    W, D = tw * K.T, th * K.T
    if kind == 'house':
        if variant in (0, 4): sea_pinks(k, (x0 + .6, y0 - .35, 0), 6, variant)
        if variant == 1: washing_line(k, st, (x1 + .25, y0 + .3), (x1 + .25, y1 - .2), variant)
        if variant == 2: ivy(k, st, 'E', rect, y0 + .3, y1 - .3, 2.6, variant)
        if variant == 3: crate(k, st, x1 - .5, y0 - .45)
        if variant == 4:
            for i in range(3): creel(k, st, x1 + .35, y0 + .5 + i * .65)
        if variant == 5: sea_pinks(k, (x1 - .6, y0 - .35, 0), 5, 15); crate(k, st, x0 + .5, y0 - .45, 0, .45)
        if variant == 6: ivy(k, st, 'S', rect, x0 + .2, x0 + 1.4, 2.2, 16); crate(k, st, x1 - .4, y0 - .45, 0, .45)
        if variant == 7: sea_pinks(k, (x0 + .5, y0 - .35, 0), 7, 17); washing_line(k, st, (x1 + .25, y0 + .2), (x1 + .25, y1 - .3), 17)
        dry_wall(k, st, [(x1 + .45, -D + .15), (x1 + .45, y1)], .8, variant)
        grass_tufts(k, [(x0 + .2, y0 - .25, 0), (x1 + .2, y1 - .3, 0), (x0 + 1.6, y0 - .35, 0)], variant)
    elif kind == 'tavern':
        sea_pinks(k, (x0 + .5, y0 - 1.6, 0), 5, 9); crate(k, st, x1 - 1.8, y0 - .6); grass_tufts(k, [(x0 + .3, y0 - 1.8, 0), (x1 - .2, y0 - 1.9, 0)], 9)
    elif kind == 'harbour':
        for i in range(5): creel(k, st, x0 + 6.0 + (i % 3) * .62, y0 - .55 - (i // 3) * .6)
        for i in range(2): crate(k, st, x0 + .5 + i * .62, y0 - 1.3, 0, .5)
        k.hexa(K.mat('net', '#5a5848', 'plain', .95), [(x0 + 7.8, y0 - 1.5, .02), (x0 + 9.2, y0 - 1.5, .02), (x0 + 9.2, y0 - .4, .02), (x0 + 7.8, y0 - .4, .02)], [(x0 + 7.8, y0 - 1.5, .1), (x0 + 9.2, y0 - 1.5, .1), (x0 + 9.2, y0 - .4, .1), (x0 + 7.8, y0 - .4, .1)])
    elif kind == 'chapel':
        grass_tufts(k, [(x1 - .3, y0 + 1.0 + i * .7, 0) for i in range(5)], 4)
    elif kind == 'smithy':
        crate(k, st, x0 + .6, y0 + .5, 0, .45)
    elif kind == 'library':
        sea_pinks(k, (x0 + .8, y0 - .4, 0), 6, 21); sea_pinks(k, (x1 - .8, y0 - .4, 0), 6, 22)
        grass_tufts(k, [(x1 + .25, y0 + 1 + i * .9, 0) for i in range(4)], 21)
    elif kind == 'hall':
        sea_pinks(k, (x0 + 1.0, y0 - .45, 0), 6, 12); sea_pinks(k, (x1 - 1.0, y0 - .45, 0), 6, 13)

# ================================================================ render: Cycles, colour 2x + 1x, shadow layer
def pick_device(sc):
    """IRON_OATH_CYCLES_DEVICE = OPTIX | CUDA | METAL | CPU; unset: the first of OPTIX, CUDA, METAL that has a device, else CPU.
    Only devices of the chosen type are enabled (the pod's RTX 4090 renders with OptiX, the Mac with Metal)."""
    want = os.environ.get('IRON_OATH_CYCLES_DEVICE', '').strip().upper()
    order = [want] if want else ['OPTIX', 'CUDA', 'METAL', 'CPU']
    chosen = 'CPU'
    try: pr = bpy.context.preferences.addons['cycles'].preferences
    except Exception: pr = None
    for typ in order:
        if typ == 'CPU' or pr is None: chosen = 'CPU'; break
        try:
            pr.compute_device_type = typ; pr.get_devices()
            devs = [d for d in pr.devices if d.type == typ]
            if not devs: continue
            for d in pr.devices: d.use = d.type == typ
            chosen = typ; break
        except Exception: continue  # this build/platform has no such backend
    if want and chosen != want: print('CYCLES_DEVICE requested', want, 'unavailable; falling back to CPU', flush=True)
    if chosen == 'CPU':
        sc.cycles.device = 'CPU'
        if pr is not None:
            try: pr.compute_device_type = 'NONE'
            except Exception: pass
    else: sc.cycles.device = 'GPU'
    names = [d.name for d in pr.devices if d.use] if pr is not None and chosen != 'CPU' else ['CPU']
    print('CYCLES_DEVICE', chosen, names, flush=True)
    return chosen

def setup():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'
    pick_device(sc)
    c = sc.cycles; c.samples = SAMPLES; c.use_denoising = True; c.use_adaptive_sampling = True; c.adaptive_threshold = .02
    c.max_bounces = 6; c.diffuse_bounces = 3; c.glossy_bounces = 2; c.transparent_max_bounces = 12; c.transmission_bounces = 2
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'AgX'
    try: sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    frm = apply_light(sc, LIGHT)
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.clip_start = .1; cam.clip_end = 600
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
    co.rotation_euler = K.FWD.to_track_quat('-Z', 'Y').to_euler()
    root = bpy.data.objects.new('ROOT', None); sc.collection.objects.link(root); root.scale = (1, 1, K.KZ)
    return sc, co, root, frm

def apply_light(sc, light):
    """World + sun for one light set (see LIGHT_SETS). Returns the unit vector toward the sun."""
    L = LIGHT_SETS[light]
    for o in [o for o in bpy.data.objects if o.name.startswith('sun')]: bpy.data.objects.remove(o, do_unlink=True)
    sc.view_settings.exposure = float(ARGS.get('exposure', L['exposure']))
    world = bpy.data.worlds.new('sky-' + light); sc.world = world; world.use_nodes = True; wn = world.node_tree.nodes
    bg = wn['Background']
    if 'flat' in L:   # overcast / night: an even dome, no sky gradient
        bg.inputs['Color'].default_value = lin(L['flat']); bg.inputs['Strength'].default_value = L['flatk']
    else:
        try:
            sky = wn.new('ShaderNodeTexSky')
            for t in ('MULTIPLE_SCATTERING', 'NISHITA'):
                try: sky.sky_type = t; break
                except Exception: pass
            sky.sun_disc = False; sky.sun_elevation = math.radians(L['el']); sky.sun_rotation = math.radians(L['az'] + 180)
            warm = wn.new('ShaderNodeMix'); warm.data_type = 'RGBA'; warm.blend_type = 'MULTIPLY'; warm.inputs[0].default_value = .35; warm.inputs[7].default_value = lin(L['skymix'])
            world.node_tree.links.new(sky.outputs[0], warm.inputs[6]); world.node_tree.links.new(warm.outputs[2], bg.inputs['Color']); bg.inputs['Strength'].default_value = L['sky']
        except Exception as e:
            print('sky fallback', e); bg.inputs['Color'].default_value = lin('#a8b8cc'); bg.inputs['Strength'].default_value = .6
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = L['energy']; sun.angle = math.radians(L['angle']); sun.color = lin(L['col'])[:3]
    so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so)
    az, el = math.radians(L['az']), math.radians(L['el'])
    frm = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
    so.rotation_euler = (-frm).to_track_quat('-Z', 'Y').to_euler()
    return frm

def bounds(objs, extra=()):
    bpy.context.view_layer.update(); xs, ys = [], []
    for o in objs:
        if o.type != 'MESH': continue
        mw = o.matrix_world
        for v in o.data.vertices:
            w = mw @ v.co; xs.append(w.dot(K.RIGHT)); ys.append(w.dot(K.UP))
    for p in extra:
        w = Vector((p[0], p[1], p[2] * K.KZ)); xs.append(w.dot(K.RIGHT)); ys.append(w.dot(K.UP))
    return xs, ys

def framing(sc, co, xs, ys, ppm, pad=6):
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    W = math.ceil((maxx - minx) * ppm) + 2 * pad; H = math.ceil((maxy - miny) * ppm) + 2 * pad; W += W % 2; H += H % 2
    left = minx - pad / ppm; top = maxy + pad / ppm
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, 100
    co.data.ortho_scale = max(W, H) / ppm
    co.location = K.RIGHT * (left + W / ppm / 2) + K.UP * (top - H / ppm / 2) - K.FWD * 150
    to_px = lambda p: [round((K.proj(p)[0] - left) * ppm, 1), round((top - K.proj(p)[1]) * ppm, 1)]
    return W, H, to_px, left, top

def webp_size(path):
    b = open(path, 'rb').read(30); ch = b[12:16]
    if ch == b'VP8X': return [1 + int.from_bytes(b[24:27], 'little'), 1 + int.from_bytes(b[27:30], 'little')]
    if ch == b'VP8L': v = int.from_bytes(b[21:25], 'little'); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]
    return [int.from_bytes(b[26:28], 'little') & 0x3fff, int.from_bytes(b[28:30], 'little') & 0x3fff]

def save_webp(sc, path, quality=QUALITY):
    sc.render.image_settings.file_format = 'WEBP'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.quality = quality
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)

def downscale(src, dst, W, H):
    im = bpy.data.images.load(src); im.scale(max(1, W // 2), max(1, H // 2))
    im.filepath_raw = dst; im.file_format = 'WEBP'
    try: im.save(filepath=dst, quality=QUALITY)
    except TypeError: im.save()
    bpy.data.images.remove(im)

def shadow_pass(sc, co, objs, frm, path, extent_pts):
    """Shadow-only sprite at 1x: geometry hidden from the camera but casting onto a shadow catcher."""
    xs, ys = [], []
    d = Vector((-frm.x, -frm.y, 0)).normalized() / max(.12, frm.z / max(1e-6, math.hypot(frm.x, frm.y)))   # shadow length per metre of height (tan of this set's sun elevation)
    pts = []
    for o in objs:
        if o.type != 'MESH' or o.get('layer') == 'snow': continue
        mw = o.matrix_world
        vv = o.data.vertices; step = max(1, len(vv) // 400)
        for i in range(0, len(vv), step):
            w = mw @ vv[i].co; z = w.z / K.KZ
            pts.append((w.x, w.y, 0)); pts.append((w.x + d.x * z, w.y + d.y * z, 0))
    pts += list(extent_pts)
    xs = [Vector((p[0], p[1], 0)).dot(K.RIGHT) for p in pts]; ys = [Vector((p[0], p[1], 0)).dot(K.UP) for p in pts]
    W, H, to_px, left, top = framing(sc, co, xs, ys, K.PPM, pad=10)
    gx = [p[0] for p in pts]; gy = [p[1] for p in pts]
    me = bpy.data.meshes.new('catcher'); bm = bmesh.new()
    vs = [bm.verts.new(v) for v in ((min(gx) - 3, min(gy) - 3, 0), (max(gx) + 3, min(gy) - 3, 0), (max(gx) + 3, max(gy) + 3, 0), (min(gx) - 3, max(gy) + 3, 0))]
    bm.faces.new(vs); bm.to_mesh(me); bm.free()
    plane = bpy.data.objects.new('catcher', me); sc.collection.objects.link(plane); plane.is_shadow_catcher = True
    if META_ONLY:
        bpy.data.objects.remove(plane, do_unlink=True); bpy.data.meshes.remove(me); return W, H, to_px((0, 0, 0))
    saved = []
    for o in objs: saved.append((o, o.visible_camera)); o.visible_camera = False
    samples = sc.cycles.samples; sc.cycles.samples = SHADOW_SAMPLES
    save_webp(sc, path, 80)
    sc.cycles.samples = samples
    im = bpy.data.images.load(path); px = np.array(im.pixels[:], np.float32).reshape(-1, 4)  # drop the faint sky-occlusion haze
    a = np.clip((px[:, 3] - .06) / .94, 0, 1); px[:, :3] = 0; px[:, 3] = a
    im.pixels = px.ravel()
    try: im.save(filepath=path, quality=80)
    except TypeError: im.save()
    bpy.data.images.remove(im)
    for o, v in saved: o.visible_camera = v
    bpy.data.objects.remove(plane, do_unlink=True); bpy.data.meshes.remove(me)
    return W, H, to_px((0, 0, 0))

# ================================================================ curtain walls: granite sea wall with drum towers
WALL_H, GATE_H, WALL_T, TOWER_H = 5.5, 8.0, .8, 9.0   # metres / cells, as iso-painter's paintWallRun (same game box)
def merlons(k, st, p0, p1, z, side):
    p0, p1 = Vector(p0), Vector(p1); d = p1 - p0; L = d.length; d.normalize(); n = int(L / 1.1)
    for i in range(n):
        a = p0 + d * (i * L / n + .1); b = p0 + d * (i * L / n + L / n * .55)
        k.obox(st.stone, (a.x + side[0], a.y + side[1], z + .45), (b.x + side[0], b.y + side[1], z + .45), .32, .9)
        k.box(st.snow, min(a.x, b.x) + side[0] - .16, min(a.y, b.y) + side[1] - .16, z + .9, max(a.x, b.x) + side[0] + .16, max(a.y, b.y) + side[1] + .16, z + .98, layer='snow')

def wall_run(k, st, rel, gate):
    T = K.T; along_x = abs(rel[1]) < 1e-6; h = GATE_H if gate else WALL_H; t = WALL_T * T / 2
    if along_x: x0, x1, y0, y1 = 0, rel[0] * T, -t, t
    else: x0, x1, y0, y1 = -t, t, -rel[1] * T, 0
    k.box(st.rubble, x0 - .12, y0 - .12, 0, x1 + .12, y1 + .12, .9)                 # battered plinth
    k.box(st.rubble, x0, y0, .9, x1, y1, h - .9)
    k.box(st.stone, x0 - .1, y0 - .1, h - .9, x1 + .1, y1 + .1, h - .55)             # string course
    k.box(st.rubble, x0, y0, h - .55, x1, y1, h)
    k.box(st.plank if gate else st.stone, x0 + .1, y0 + .1, h, x1 - .1, y1 - .1, h + .06)   # wall walk
    k.box(st.snow, x0 + .1, y0 + .1, h + .06, x1 - .1, y1 - .1, h + .14, layer='snow')
    if along_x: merlons(k, st, (x0, y0 + .16), (x1, y0 + .16), h, (0, 0)); merlons(k, st, (x0, y1 - .16), (x1, y1 - .16), h, (0, 0))
    else: merlons(k, st, (x0 + .16, y1), (x0 + .16, y0), h, (0, 0)); merlons(k, st, (x1 - .16, y1), (x1 - .16, y0), h, (0, 0))
    R = random.Random(int(rel[0] * 1000 + rel[1] * 7 + gate))
    for i in range(3):  # weathering: lichen-streaked drain spouts and patched masonry
        u = R.uniform(.15, .85)
        if along_x: k.box(st.stone, x0 + (x1 - x0) * u - .12, y0 - .25, h - 1.3, x0 + (x1 - x0) * u + .12, y0, h - 1.1)
        else: k.box(st.stone, x1, y0 + (y1 - y0) * u - .12, h - 1.3, x1 + .25, y0 + (y1 - y0) * u + .12, h - 1.1)
    if gate:  # arched gateway with oak doors, iron straps and voussoirs, on the visible face
        w, dh = 2.6 * T / 1.5 * .9, 4.2
        if along_x: cx, face, rect = (x0 + x1) / 2, 'S', (x0, y0, x1, y1)
        else: cx, face, rect = (y0 + y1) / 2, 'E', (x0, y0, x1, y1)
        u = cx  # face_pt takes the absolute coordinate along the face
        a, b = K.face_pt(face, u - w / 2, 0, .02, rect), K.face_pt(face, u + w / 2, dh - w / 2, .06, rect)
        k.box(st.door, min(a[0], b[0]), min(a[1], b[1]), 0, max(a[0], b[0]), max(a[1], b[1]), dh - w / 2)
        for j in range(9):  # semicircular head as a fan of planks plus voussoirs
            t0, t1 = math.pi * j / 9, math.pi * (j + 1) / 9
            pa = [K.face_pt(face, u + math.cos(tt) * w / 2, dh - w / 2 + math.sin(tt) * w / 2, .06, rect) for tt in (t0, t1)]
            c0 = K.face_pt(face, u, dh - w / 2, .06, rect)
            k.poly(st.door, [c0, pa[0], pa[1]], [(0, 1, 2)])
            v0 = [K.face_pt(face, u + math.cos(tt) * (w / 2 + .45), dh - w / 2 + math.sin(tt) * (w / 2 + .45), .1, rect) for tt in (t0, t1)]
            v1 = [K.face_pt(face, u + math.cos(tt) * w / 2, dh - w / 2 + math.sin(tt) * w / 2, .1, rect) for tt in (t0, t1)]
            k.hexa(st.stone, [v1[0], v0[0], v0[1], v1[1]], [K.face_pt(face, u + math.cos(tt) * r_, dh - w / 2 + math.sin(tt) * r_, -.05, rect) for tt, r_ in ((t0, w / 2), (t0, w / 2 + .45), (t1, w / 2 + .45), (t1, w / 2))])
        for zz in (.8, 2.2, 3.2):  # iron straps
            p, q = K.face_pt(face, u - w / 2 + .1, zz, .08, rect), K.face_pt(face, u + w / 2 - .1, zz + .08, .1, rect)
            k.box(st.iron, min(p[0], q[0]), min(p[1], q[1]), p[2], max(p[0], q[0]), max(p[1], q[1]), q[2])
        sh = K.face_pt(face, u, dh + .9, .12, rect)  # heraldic plaque above the arch
        p, q = K.face_pt(face, u - .5, dh + .9, .02, rect), K.face_pt(face, u + .5, dh + 1.9, .1, rect)
        k.box(plain_hd('hd-banner-blue', '#2a4a6a', .8, scale=20), min(p[0], q[0]), min(p[1], q[1]), p[2], max(p[0], q[0]), max(p[1], q[1]), q[2])
    return (x0, y0, x1, y1), h + .9

def drum_tower(k, st):
    r = 2.4 * K.T / 2 * .82; h = TOWER_H
    k.cyl(st.rubble, (0, 0), r + .18, 0, 1.0, n=28)
    k.cyl(st.rubble, (0, 0), r, 1.0, h, n=28)
    k.cyl(st.stone, (0, 0), r + .25, h, h + .45, n=28)                            # corbelled ring
    k.cyl(st.rubble, (0, 0), r + .2, h + .45, h + 1.2, n=28)                       # parapet
    for i, a in enumerate((-2.2, -1.2, -.2, .8)):                                  # arrow slits on the visible side
        for z in (3.0, 6.0):
            k.box(st.iron, math.cos(a - .8) * r - .06, math.sin(a - .8) * r - .06, z, math.cos(a - .8) * r + .06, math.sin(a - .8) * r + .06, z + 1.1)
    apex = (0, 0, h + 5.2); n = 20
    for i in range(n):  # conical slate roof laid slate by slate, face by face
        a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        e0 = (math.cos(a0) * (r + .45), math.sin(a0) * (r + .45), h + 1.0); e1 = (math.cos(a1) * (r + .45), math.sin(a1) * (r + .45), h + 1.0)
        k.poly(st.roofs['slate'], [e0, e1, apex], [(0, 1, 2)])
        lay_slates(k, st.slate, e1, e0, apex, apex, 900 + i, width=(.14, .22))
        sa = (math.cos(a0) * (r + .2), math.sin(a0) * (r + .2), h + 1.3); sb = (math.cos(a1) * (r + .2), math.sin(a1) * (r + .2), h + 1.3)
        k.poly(st.snow, [sa, sb, (0, 0, h + 5.1)], [(0, 1, 2)], layer='snow')
    k.cyl(st.iron, (0, 0), .04, h + 5.2, h + 6.2, n=6)
    k.box(plain_hd('hd-banner-blue', '#2a4a6a', .8, scale=20), .05, -.02, h + 5.5, .75, .02, h + 6.1)
    return (-r, -r, r, r), h + 6.2

WALLS = []  # filled from --walls layout.json
if ARGS.get('walls'):
    _w = json.load(open(ARGS['walls'])); WALLS = [(r_['rel'], r_['gate']) for r_ in _w.get('wallRuns', [])]

# ================================================================ catalogue (Westmark flagship + shared pieces)
def catalogue():
    out = []
    for i, (traits, v) in enumerate(WESTMARK_HD_HOUSES):
        out.append(('Westmark', 'house', i, lambda k, st, v=v: K.house(k, st, 4, 4, v), (4, 4)))
    W = {'roof': 'slate', 'trim': 0}
    out += [
        ('Westmark', 'tavern', 0, lambda k, st: K.tavern(k, st, 8, 5, dict(W, ground='stone', upper='whitewash')), (8, 5)),
        ('Westmark', 'smithy', 0, lambda k, st: K.smithy(k, st, 6, 5, dict(W, finish='rubble')), (6, 5)),
        ('Westmark', 'chapel', 0, lambda k, st: K.chapel(k, st, 6, 8, dict(W, finish='stone')), (6, 8)),
        ('Westmark', 'hall', 0, lambda k, st: K.hall(k, st, 9, 7, dict(W, ground='stone', upper='whitewash', shutters=True, porch='stone', banner='#2a4a6a')), (9, 7)),
        ('Westmark', 'stable', 0, lambda k, st: K.stable(k, st, 7, 5, dict(W, finish='rubble')), (7, 5)),
        ('Westmark', 'mill', 0, lambda k, st: K.mill(k, st, 6, 5, dict(W, ground='rubble', upper='whitewash')), (6, 5)),
        ('Westmark', 'harbour', 0, lambda k, st: K.harbour(k, st, 9, 5, dict(W)), (9, 5)),
        ('Westmark', 'keep', 0, lambda k, st: hd_keep(k, st, 11, 9, dict(W, banner='#2a4a6a')), (11, 9)),
        ('Westmark', 'library', 0, lambda k, st: library(k, st, 8, 6, {}), (8, 6)),
    ]
    for i, v in enumerate([dict(awning=('#a83a2a', '#e8e0cc'), goods='produce', seed=1), dict(awning=('#2f5a8a', '#e8e0cc'), goods='cloth', seed=2), dict(awning=('#b8903a', '#5a4030'), goods='pottery', seed=3)]):
        out.append(('any', 'marketstall', i, lambda k, st, v=v: K.stall(k, st, v), (1.6, 1.1)))
    out.append(('any', 'well', 0, lambda k, st: K.well(k, st, {}), (2.2, 2.2)))
    for i, (rel, gate) in enumerate(WALLS): out.append(('Westmark', 'wallrun', i, lambda k, st, rel=rel, gate=gate: wall_run(k, st, rel, gate), (abs(rel[0]) or WALL_T, abs(rel[1]) or WALL_T)))
    out.append(('Westmark', 'walltower', 0, lambda k, st: drum_tower(k, st), (2.4, 2.4)))
    return out
TREES = [('broadleaf', 3), ('pine', 3), ('gorse', 2), ('birch', 2), ('apple', 2)]
PROPS = ['barrel', 'bucket', 'cart', 'logs', 'bush', 'shrub', 'haystack']

def main():
    out_dir = PREVIEW if PREVIEW else OUT; os.makedirs(out_dir, exist_ok=True)
    sc, co, root, frm = setup()
    global HD_ST, LIGHT
    mpath = os.path.join(OUT, 'manifest.json')
    old = json.load(open(mpath)) if os.path.exists(mpath) else {'sprites': []}
    sprites = {s['key']: s for s in old.get('sprites', [])}
    sha = hashlib.sha256(open(os.path.abspath(__file__), 'rb').read() + open(os.path.join(HERE, 'kit.py'), 'rb').read()).hexdigest()[:16]
    commit = os.environ.get('IRON_OATH_GENERATOR_COMMIT', '').strip()  # remote jobs carry the commit they were packed from
    if not commit:
        try: import subprocess; commit = subprocess.check_output(['git', '-C', K.REPO, 'log', '-1', '--format=%H', '--', 'tools/blender/hd.py'], text=True, stderr=subprocess.DEVNULL, timeout=10).strip() or 'uncommitted'
        except Exception: commit = 'unknown'  # no git in a job folder: the sha256_16 of the scripts still identifies them
    generator = {'script': 'tools/blender/hd.py', 'commit': commit, **({'metaOnly': 'entries rebuilt from the same geometry for images rendered by an interrupted run'} if META_ONLY else {}), 'sha256_16': sha, 'blender': bpy.app.version_string, 'engine': 'CYCLES ' + sc.cycles.device, 'samples': SAMPLES}
    jobs = [('building',) + j for j in catalogue()] + [('tree', 'any', sp, v, None, (1, 1)) for sp, n in TREES for v in range(n)] + [('prop', 'any', p, 0, None, (1, 1)) for p in PROPS]
    t_all = time.time(); count = 0; touched = set()
    for LIGHT in LIGHTS:
      frm = apply_light(sc, LIGHT)
      st = HDStyle('Westmark'); HD_ST = st   # per set: the glazing glows in the evening and night sets
      for (cat, style, kind, variant, fn, foot) in jobs:
          base = style + ':' + kind + ':' + str(variant)
          if ONLY and not any(o in base for o in ONLY): continue
          seasons = ['summer', 'winter'] if cat != 'tree' else (['summer', 'autumn', 'winter'] if kind not in ('pine', 'gorse') else ['summer', 'winter'])
          if cat == 'prop': seasons = ['any']
          seasons = [s for s in seasons if s in SEASONS_ON or s == 'any']
          geo = None
          for season in seasons:
              t0 = time.time()
              if geo is None or cat == 'tree':
                  if geo: K.clear_kit(geo[0])
                  k = K.Kit(); st.seed = zlib.crc32(base.encode()) % 1000
                  if cat == 'building':
                      rect, height = fn(k, st); dress(k, st, kind, variant, rect, *foot) if kind in K.FOOT or kind == 'library' else None; origin = 'footprint-corner'
                  elif cat == 'tree': height = hd_tree(k, st, kind, variant, season); rect = (-.4, -.4, .4, .4); origin = 'centre'
                  else:
                      height = hd_bush(k, st, season, kind) if kind in ('bush', 'shrub') else hd_haystack(k, st) if kind == 'haystack' else K.prop(k, st, kind)
                      rect = (-.5, -.5, .5, .5); origin = 'centre'
                  objs = k.build(root); geo = (objs, k, rect, height, origin)
              objs, k, rect, height, origin = geo
              winter = season == 'winter'
              for o in objs:
                  if o.get('layer') == 'snow': o.hide_render = not winter
                  if o.get('layer') == 'slates': o.hide_render = winter  # winter roofs are under snow
              vis = [o for o in objs if not o.hide_render]
              xs, ys = bounds(vis)
              W, H, to_px, left, top = framing(sc, co, xs, ys, K.PPM2)
              hull = K.convex_hull([((x - left) * K.PPM2, (top - y) * K.PPM2) for x, y in zip(xs, ys)])
              stem = (style + '-' + kind + '-' + str(variant) + '-' + season).lower()
              if LIGHT != 'day':
                  count += render_light_set(sc, co, objs, k, frm, out_dir, stem, sprites, style, kind, variant, season, W, H, rect, generator, touched)
                  continue
              if ARGS.get('skip-done') and ('baked:' + style + ':' + kind + ':' + str(variant) + ':' + season) in sprites and sprites['baked:' + style + ':' + kind + ':' + str(variant) + ':' + season].get('quality') == 'hd' and os.path.exists(os.path.join(out_dir, stem + '.shadow.webp')):
                  print('SKIP (already HD)', stem, flush=True); continue
              f2, f1, fs = stem + '.webp', stem + '@1x.webp', stem + '.shadow.webp'
              if META_ONLY:
                  if not all(os.path.exists(os.path.join(out_dir, f)) for f in (f2, f1, fs)): print('META-ONLY: not rendered yet', stem, flush=True); continue
                  got = webp_size(os.path.join(out_dir, f2))
                  if got != [W, H]: print('META-ONLY: geometry differs from the rendered file', stem, got, [W, H], flush=True); continue
              else:
                  save_webp(sc, os.path.join(out_dir, f2))
                  downscale(os.path.join(out_dir, f2), os.path.join(out_dir, f1), W, H)
              sW, sH, sA = shadow_pass(sc, co, objs, frm, os.path.join(out_dir, fs), [(rect[0], rect[1], 0), (rect[2], rect[3], 0)])
              x0, y0, x1, y1 = rect; T = K.T
              key = 'baked:' + style + ':' + kind + ':' + str(variant) + ':' + season
              sprites[key] = {
                  'key': key, 'style': style, 'kind': kind, 'variant': variant, 'season': season,
                  'category': cat if (kind in K.FOOT or kind == 'library' or cat != 'building') else 'piece', 'file': f2, 'size': [W, H], 'res': 2,
                  'anchor': to_px((0, 0, 0)), 'origin': origin, 'footprint': list(foot),
                  'collision': [[round(x0 / T, 3), round(-y1 / T, 3)], [round(x1 / T, 3), round(-y1 / T, 3)], [round(x1 / T, 3), round(-y0 / T, 3)], [round(x0 / T, 3), round(-y0 / T, 3)]] if origin == 'footprint-corner' else [[-.25, -.25], [.25, -.25], [.25, .25], [-.25, .25]],
                  'mass': K.mass_of(rect, height) if origin == 'footprint-corner' else None, 'height': round(height, 2),
                  'hit': [[round(a, 1), round(b, 1)] for a, b in hull],
                  'door': [math.floor(foot[0] / 2), foot[1]] if cat == 'building' and (kind in K.FOOT or kind == 'library') else None,
                  'smoke': [to_px(p) for p in k.smoke], 'forge': to_px(k.forge) if k.forge else None,
                  'mobile': {'file': f1, 'size': [W // 2, H // 2], 'res': 1},
                  'shadow': {'file': fs, 'size': [sW, sH], 'res': 1, 'anchor': sA},
                  'licence': K.LICENCE, 'generator': generator, 'approval': K.APPROVAL, 'quality': 'hd',
              }
              if kind == 'house' and style == 'Westmark': sprites[key]['traits'] = WESTMARK_HD_HOUSES[variant][0]
              if kind in ('wallrun', 'walltower'):  # curtain-wall pieces: placed at the run start / tower centre like paintWallRun
                  e = sprites[key]; e['origin'] = 'run-start' if kind == 'wallrun' else 'centre'; e['category'] = 'piece'
                  e['collision'] = [[round(x0 / T, 3), round(-y1 / T, 3)], [round(x1 / T, 3), round(-y1 / T, 3)], [round(x1 / T, 3), round(-y0 / T, 3)], [round(x0 / T, 3), round(-y0 / T, 3)]]
                  e['box'] = {'x0': round(x0 / T, 3), 'y0': round(-y1 / T, 3), 'x1': round(x1 / T, 3), 'y1': round(-y0 / T, 3)}; e['mass'] = None; e['door'] = None
                  if kind == 'wallrun': e['rel'], e['gate'] = WALLS[variant][0], WALLS[variant][1]
              count += 1; touched.add(key)
              if not PREVIEW: write_manifest(mpath, sprites, generator, touched)  # per sprite: an interrupted run keeps what it finished
              print('BAKED', key, W, 'x', H, 'shadow', sW, 'x', sH, round(time.time() - t0, 1), 's', flush=True)
          if geo: K.clear_kit(geo[0])
    if not PREVIEW: write_manifest(mpath, sprites, generator, touched)
    print('DONE', count, 'in', round(time.time() - t_all, 1), 's', flush=True)

def render_light_set(sc, co, objs, k, frm, out_dir, stem, sprites, style, kind, variant, season, W, H, rect, generator, touched):
    """Render one sprite under a non-day light set into `sprites[key].lights[LIGHT]`. The day entry must already exist
    with the same pixel size: the set reuses its anchor, hit polygon and smoke points, so only textures change."""
    key = 'baked:' + style + ':' + kind + ':' + str(variant) + ':' + season
    base = sprites.get(key)
    if not base or base.get('size') != [W, H]:
        print('LIGHT SKIP (no day sprite of this size)', key, base and base.get('size'), [W, H], flush=True); return 0
    t0 = time.time(); ls = stem + '-' + LIGHT
    f2, f1, fs = ls + '.webp', ls + '@1x.webp', ls + '.shadow.webp'
    save_webp(sc, os.path.join(out_dir, f2)); downscale(os.path.join(out_dir, f2), os.path.join(out_dir, f1), W, H)
    sW, sH, sA = shadow_pass(sc, co, objs, frm, os.path.join(out_dir, fs), [(rect[0], rect[1], 0), (rect[2], rect[3], 0)])
    L = LIGHT_SETS[LIGHT]
    base.setdefault('lights', {})[LIGHT] = {'file': f2, 'size': [W, H], 'res': 2, 'mobile': {'file': f1, 'size': [W // 2, H // 2], 'res': 1},
        'shadow': {'file': fs, 'size': [sW, sH], 'res': 1, 'anchor': sA}, 'sun': {'azimuth': L['az'], 'elevation': L['el']}, 'generator': generator}
    touched.add(key)
    if not PREVIEW: write_manifest(os.path.join(OUT, 'manifest.json'), sprites, generator, touched)
    print('BAKED', key, LIGHT, W, 'x', H, 'shadow', sW, 'x', sH, round(time.time() - t0, 1), 's', flush=True)
    return 1

def write_manifest(mpath, sprites, generator, touched=()):
    """Merge this run's sprites into the manifest as it is on disk now (other runs' sprites and grounds are kept)."""
    if True:
        old = json.load(open(mpath)) if os.path.exists(mpath) else {}
        mine = set(touched) | {s['key'] for s in sprites.values() if s.get('generator') is generator}
        merged = {s['key']: s for s in old.get('sprites', [])}; merged.update({k: sprites[k] for k in mine})
        man = old
        man.update({'schema': 2, 'name': 'Iron Oath Westmark architecture kit (HD flagship, Cycles)', 'licence': K.LICENCE, 'approval': K.APPROVAL})
        if 'day' in LIGHTS or 'generator' not in man: man['generator'] = generator
        man['lightSets'] = sorted(set(man.get('lightSets') or ['day']) | set(LIGHTS))
        man.setdefault('projection', {'tileWidth': 64, 'tileHeight': 32, 'metresPerTile': K.T, 'pixelsPerMetreVertical': K.ZU, 'res': 2})
        man['projection'].update({'camera': 'orthographic, yaw 45 from the south-east, elevation 30', 'sun': {'azimuth': K.SUN_AZ, 'elevation': K.SUN_EL}, 'groundShadows': 'separate shadow sprites (shadow catcher), never in the colour sprite'})
        man['sprites'] = sorted(merged.values(), key=lambda s: s['key'])
        tmp = mpath + '.tmp'
        with open(tmp, 'w') as f: json.dump(man, f, indent=1)
        os.replace(tmp, mpath)

if __name__ == '__main__':
    main()
