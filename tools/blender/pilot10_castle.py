# Pilot #10 (Castle Delmont map-to-ground), PROCEDURAL baseline. PROVISIONAL: not approved art.
# Builds ONE editable Blender master of Castle Delmont's approach, south gatehouse, courtyard and keep / great hall
# from the canonical data exported by scripts/pilot10/export-castle-source.mjs (settlement footprint: curtain rect,
# towers, gates, building rects and doors; 1 tile = 1.5 m) - no image-to-3D, no AI reconstruction, no third-party mesh.
# Third-party inputs: Poly Haven CC0 texture sets already cleared for the dev slice (castle_wall_slates,
# cobblestone_floor_08, dirt_floor) for the master and its renders only. The GLB is exported WITHOUT images: the dev
# page applies the same CC0 carriers it already serves. Timber, plaster, roof slate and iron are procedural shaders.
#
#   blender -b --factory-startup --python tools/blender/pilot10_castle.py -- SOURCE.json OUTDIR TEXDIR [--render WxH]
# OUTDIR receives castle-delmont-pilot10.blend, castle-delmont-pilot10.glb, anchors.json, renders/*.png and timings.
# Model space (metres, Blender Z up): origin = centre of the main (south) gate on the ground, +Y into the castle (north
# in the settlement map), +X east. Settlement tile (c, r) -> x = (c - gateC) * 1.5, y = (gateR - r) * 1.5.
import bpy, bmesh, json, math, os, sys, time
from mathutils import Vector, Matrix

a = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT, TEX = a[0], a[1], a[2]
RES = next((a[i + 1] for i in range(len(a) - 1) if a[i] == '--render'), None)
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
src = json.load(open(SRC))
F = src['footprint']; TM = F['tileMetres']
main_gate = next(g for g in F['gates'] if g[2] == 'x')  # the gate in a run along x (the south curtain)
GC, GR = main_gate[0], main_gate[1]
def P(c, r): return ((c - GC) * TM, (GR - r) * TM)
C0, R0, C1, R1 = F['rect']
X0, Y1 = P(C0, R0); X1, Y0 = P(C1, R1)  # x0 < x1, y0 = 0 (south curtain) < y1

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'

def coll(name, parent=None):
    c = bpy.data.collections.new(name); (parent or scene.collection).children.link(c); return c
C_MAIN = coll('CastleDelmont_pilot10'); C_COL = coll('COLLISION'); C_ANC = coll('ANCHORS'); C_CAM = coll('CAMERAS')

# ---------------- materials ----------------
def img(name):
    p = os.path.join(TEX, name)
    return bpy.data.images.load(p, check_existing=True) if os.path.exists(p) else None
def pbr(name, base, rough=.9, diff=None, nor=None, arm=None, scale=1.0, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; bs = nt.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (*base, 1); bs.inputs['Roughness'].default_value = rough; bs.inputs['Metallic'].default_value = metal
    if diff:
        uv = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (scale, scale, scale)
        nt.links.new(uv.outputs['UV'], mp.inputs['Vector'])
        d = nt.nodes.new('ShaderNodeTexImage'); d.image = img(diff); nt.links.new(mp.outputs['Vector'], d.inputs['Vector']); nt.links.new(d.outputs['Color'], bs.inputs['Base Color'])
        if nor and img(nor):
            n = nt.nodes.new('ShaderNodeTexImage'); n.image = img(nor); n.image.colorspace_settings.name = 'Non-Color'; nm = nt.nodes.new('ShaderNodeNormalMap')
            nt.links.new(mp.outputs['Vector'], n.inputs['Vector']); nt.links.new(n.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bs.inputs['Normal'])
        if arm and img(arm):
            r = nt.nodes.new('ShaderNodeTexImage'); r.image = img(arm); r.image.colorspace_settings.name = 'Non-Color'; sp = nt.nodes.new('ShaderNodeSeparateColor')
            nt.links.new(mp.outputs['Vector'], r.inputs['Vector']); nt.links.new(r.outputs['Color'], sp.inputs['Color']); nt.links.new(sp.outputs['Green'], bs.inputs['Roughness'])
    return m
def procedural(name, base, rough, kind):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; bs = nt.nodes['Principled BSDF']
    bs.inputs['Base Color'].default_value = (*base, 1); bs.inputs['Roughness'].default_value = rough
    if kind in ('wood', 'slate', 'plaster', 'thatch'):
        tc = nt.nodes.new('ShaderNodeTexCoord'); tx = nt.nodes.new('ShaderNodeTexWave' if kind == 'wood' else 'ShaderNodeTexNoise')
        if kind == 'wood': tx.wave_type = 'BANDS'; tx.inputs['Scale'].default_value = 3.0; tx.inputs['Distortion'].default_value = 6.0
        else: tx.inputs['Scale'].default_value = {'slate': 9.0, 'plaster': 4.0, 'thatch': 20.0}[kind]
        nt.links.new(tc.outputs['Object'], tx.inputs['Vector'])
        ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = (*[c * .62 for c in base], 1); ramp.color_ramp.elements[1].color = (*[min(1, c * 1.25) for c in base], 1)
        nt.links.new(tx.outputs['Fac'] if 'Fac' in tx.outputs else tx.outputs[0], ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'], bs.inputs['Base Color'])
        bump = nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .25; nt.links.new(tx.outputs[0], bump.inputs['Height']); nt.links.new(bump.outputs['Normal'], bs.inputs['Normal'])
    return m
M = {
    'stone': pbr('stone', (.50, .48, .45), .9, 'castle_wall_slates_diff_1k.jpg', 'castle_wall_slates_nor_gl_1k.jpg', 'castle_wall_slates_arm_1k.jpg'),
    'flag': pbr('flagstone', (.42, .40, .37), .85, 'castle_wall_slates_diff_1k.jpg', 'castle_wall_slates_nor_gl_1k.jpg', 'castle_wall_slates_arm_1k.jpg'),
    'cobble': pbr('cobble', (.40, .37, .33), .9, 'cobblestone_floor_08_diff_1k.jpg', 'cobblestone_floor_08_nor_gl_1k.jpg', 'cobblestone_floor_08_arm_1k.jpg'),
    'dirt': pbr('dirt', (.36, .30, .22), .97, 'dirt_floor_diff_1k.jpg', 'dirt_floor_nor_gl_1k.jpg', 'dirt_floor_arm_1k.jpg'),
    'grass': procedural('grass', (.23, .30, .14), .95, 'plaster'),
    'timber': procedural('timber', (.27, .17, .10), .8, 'wood'),
    'oak': procedural('oak', (.36, .24, .14), .7, 'wood'),
    'plaster': procedural('plaster', (.78, .74, .64), .9, 'plaster'),
    'slate': procedural('slate', (.20, .22, .25), .75, 'slate'),
    'iron': procedural('iron', (.10, .10, .11), .5, None),
    'cloth': procedural('cloth_red', (.35, .08, .06), .9, None),
    'fire': None,
}
M['iron'].node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = .8
fm = bpy.data.materials.new('hearth_fire'); fm.use_nodes = True; b = fm.node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value = (1, .45, .12, 1); b.inputs['Emission Color'].default_value = (1, .42, .1, 1); b.inputs['Emission Strength'].default_value = 12; M['fire'] = fm

# Delmont arms (appearance.js heraldryOf('delmont'): argent and sable, fess, crescent; no crosses), painted procedurally.
ARMS = src.get('arms') or {}
assert ARMS.get('division') == 'fess' and ARMS.get('charge') == 'crescent' and 'cross' not in json.dumps(ARMS), 'canon Delmont arms expected'
def banner_image(w=128, h=256):
    im = bpy.data.images.new('delmont_arms', w, h, alpha=False); px = []
    arg, sab = (.91, .89, .85), (.12, .11, .10)
    cx, cy, R, r2 = w / 2, h * (1 - .19), min(w * .26, h * .17), min(w * .26, h * .17) * .78
    for y in range(h):
        for x in range(w):
            fy = 1 - y / h  # 0 at top
            col = sab if .38 <= fy <= .62 else arg
            d1 = math.hypot(x - cx, y - cy); d2 = math.hypot(x - (cx + R * .38), y - (cy + R * .12))
            if d1 <= R and d2 > r2: col = sab  # crescent
            if fy > .9 and (abs(x - w / 2) < (fy - .9) * w * 5): col = (.5, .55, .5)  # swallow-tail notch shows background
            px += [*col, 1]
    im.pixels = px; im.pack(); return im
BAN = banner_image()
bm_ = bpy.data.materials.new('delmont_banner'); bm_.use_nodes = True; nt = bm_.node_tree; t = nt.nodes.new('ShaderNodeTexImage'); t.image = BAN
nt.links.new(t.outputs['Color'], nt.nodes['Principled BSDF'].inputs['Base Color']); nt.nodes['Principled BSDF'].inputs['Roughness'].default_value = .95
M['banner'] = bm_

# ---------------- geometry helpers ----------------
UVS = {'stone': 2.5, 'flag': 2.5, 'cobble': 2.0, 'dirt': 3.0, 'grass': 4.0}
def box_uv(obj, size):
    me = obj.data; bm = bmesh.new(); bm.from_mesh(me); uv = bm.loops.layers.uv.verify(); mw = obj.matrix_world
    for f in bm.faces:
        n = (mw.to_3x3() @ f.normal); ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            p = mw @ l.vert.co; u, v = [(p.y, p.z), (p.x, p.z), (p.x, p.y)][ax]; l[uv].uv = (u / size, v / size)
    bm.to_mesh(me); bm.free()
def mk(name, mesh_fn, mat, parent_coll=None, uv=None):
    bm = bmesh.new(); mesh_fn(bm); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); (parent_coll or C_MAIN).objects.link(o)
    if mat: me.materials.append(M[mat])
    box_uv(o, uv or UVS.get(mat, 2.5)); return o
def cube(bm, cx, cy, z0, sx, sy, h, rot=0.0):
    r = bmesh.ops.create_cube(bm, size=1.0)['verts']
    bmesh.ops.scale(bm, vec=(sx, sy, h), verts=r); bmesh.ops.rotate(bm, verts=r, cent=(0, 0, 0), matrix=Matrix.Rotation(rot, 3, 'Z'))
    bmesh.ops.translate(bm, vec=(cx, cy, z0 + h / 2), verts=r); return r
def cyl(bm, cx, cy, z0, rad, h, seg=16, cap=True):
    r = bmesh.ops.create_cone(bm, cap_ends=cap, segments=seg, radius1=rad, radius2=rad, depth=h)['verts']
    bmesh.ops.translate(bm, vec=(cx, cy, z0 + h / 2), verts=r); return r
def cone(bm, cx, cy, z0, rad, h, seg=16):
    r = bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=rad, radius2=0.0, depth=h)['verts']
    bmesh.ops.translate(bm, vec=(cx, cy, z0 + h / 2), verts=r); return r
def apply_bool(o, cutters, op='DIFFERENCE'):
    for c in cutters:
        md = o.modifiers.new('cut', 'BOOLEAN'); md.operation = op; md.object = c; md.solver = 'EXACT'
        try: md.use_self = True
        except Exception: pass
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=md.name)
    for c in cutters: bpy.data.objects.remove(c, do_unlink=True)
def cutter(name, fn):
    bm = bmesh.new(); fn(bm); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); scene.collection.objects.link(o); return o
def arch_cut(bm, cx, cy, w, h, depth, axis='y', seg=12):
    # a round-headed opening: a box to the springing line plus a half cylinder
    spring = h - w / 2
    if axis == 'y': cube(bm, cx, cy, -0.5, w, depth, spring + .5)
    else: cube(bm, cx, cy, -0.5, depth, w, spring + .5)
    v = bmesh.ops.create_cone(bm, cap_ends=True, segments=seg * 2, radius1=w / 2, radius2=w / 2, depth=depth)['verts']
    bmesh.ops.rotate(bm, verts=v, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'X' if axis == 'y' else 'Y'))
    bmesh.ops.translate(bm, vec=(cx, cy, spring), verts=v)
COLS = []
def collider(name, cx, cy, sx, sy, h, rot=0.0):
    o = mk('COL_' + name, lambda bm: cube(bm, cx, cy, 0, sx, sy, h, rot), None, C_COL); o.display_type = 'WIRE'; o.hide_render = True
    o['collision'] = True; COLS.append({'name': name, 'centre': [round(cx, 3), round(cy, 3)], 'size': [round(sx, 3), round(sy, 3), round(h, 3)], 'rotZ': round(rot, 4)}); return o
ANCH = []
def anchor(name, x, y, z, **props):
    e = bpy.data.objects.new('ANCHOR_' + name, None); e.empty_display_type = 'ARROWS'; e.empty_display_size = 1.5; e.location = (x, y, z); C_ANC.objects.link(e)
    for k, v in props.items(): e[k] = v
    ANCH.append({'name': name, 'pos': [round(x, 3), round(y, 3), round(z, 3)], **props}); return e

WALL_H, WALL_T, MERLON = 8.0, 2.4, (1.2, 0.8, 1.1)
def SLOPE(x, y):  # a 2% rise to the south, starting 30 m out from the south curtain (the road keeps the same bed)
    return min(8.0, max(0.0, -y - 30.0) * 0.02)
# ---------------- ground: inner bailey (dirt), lanes (cobble), outer grass with a 2% rise to the south ----------------
def ground(bm):
    pad = 260
    g = bmesh.ops.create_grid(bm, x_segments=60, y_segments=50, size=1)['verts']
    bmesh.ops.scale(bm, vec=((X1 - X0 + 2 * pad) / 2, (Y1 - Y0 + 2 * pad) / 2, 1), verts=g)
    bmesh.ops.translate(bm, vec=((X0 + X1) / 2, (Y0 + Y1) / 2, -0.02), verts=g)
    for v in g:
        v.co.z = -0.02 + SLOPE(v.co.x, v.co.y) - (0.05 if v.co.y < 0 else 0)
mk('ground_outer', ground, 'grass')
mk('bailey_dirt', lambda bm: cube(bm, (X0 + X1) / 2, (Y0 + Y1) / 2, -0.05, X1 - X0, Y1 - Y0, 0.06), 'dirt')
lanes = F['lanes']; oc, orr = lanes['origin']
def lane_mesh(bm):
    for j, row in enumerate(lanes['rows']):
        i = 0
        while i < len(row):
            if row[i] in 'rp':
                k = i
                while k < len(row) and row[k] in 'rp': k += 1
                x0, y = P(oc + i, orr + j); x1, _ = P(oc + k, orr + j)
                cube(bm, (x0 + x1) / 2, y - TM / 2, 0.0, x1 - x0, TM, 0.035); i = k
            else: i += 1
mk('lanes_cobble', lane_mesh, 'cobble')
# the approach: cobbles from the gate for 24 m, then the dirt road bends west towards the atlas road (W-NW of the
# castle in atlas space; the settlement map puts the main gate on the south side; recorded as a known difference)
def road(bm, pts, w, z=0.04):
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        L = math.hypot(bx - ax, by - ay); rot = math.atan2(by - ay, bx - ax)
        cube(bm, (ax + bx) / 2, (ay + by) / 2, -0.02 + z, L + w * .5, w, 0.03, rot)
mk('approach_cobble', lambda bm: road(bm, [(0, 2), (0, -24)], 5.2), 'cobble')
RPTS = [(0, -24), (-2, -40), (-10, -55), (-24, -66), (-44, -74), (-70, -80)]
def road_dirt(bm):
    road(bm, RPTS, 4.6)
mk('approach_road', road_dirt, 'dirt', uv=3.0)
for v in bpy.data.objects['approach_road'].data.vertices:  # follow the outer slope
    v.co.z += SLOPE(v.co.x, v.co.y)

# ---------------- curtain walls and towers (F.towers, F.rect), gaps at the gates ----------------
towers = [P(c, r) for c, r in F['towers']]
corner = {(round(x, 2), round(y, 2)) for x, y in [P(C0, R0), P(C1, R0), P(C1, R1), P(C0, R1)]}
gates_m = [(P(g[0], g[1]), g[2]) for g in F['gates']]
def curtain(bm):
    runs = [((X0, Y0), (X1, Y0)), ((X1, Y0), (X1, Y1)), ((X1, Y1), (X0, Y1)), ((X0, Y1), (X0, Y0))]
    for (ax, ay), (bx, by) in runs:
        L = math.hypot(bx - ax, by - ay); dx, dy = (bx - ax) / L, (by - ay) / L
        cuts = []
        for (gx, gy), _ in gates_m:
            t = (gx - ax) * dx + (gy - ay) * dy; off = abs(-(gx - ax) * dy + (gy - ay) * dx)
            if off < 0.5 and 0 < t < L: cuts.append((t - 4.6, t + 4.6))
        segs, s = [], 0.0
        for c0, c1 in sorted(cuts): segs.append((s, c0)); s = c1
        segs.append((s, L))
        for s0, s1 in segs:
            if s1 - s0 < .2: continue
            m = (s0 + s1) / 2; cx, cy = ax + dx * m, ay + dy * m; rot = math.atan2(dy, dx)
            cube(bm, cx, cy, 0, s1 - s0, WALL_T, WALL_H, rot)
            collider('curtain_%d_%d' % (round(cx), round(cy)), cx, cy, s1 - s0, WALL_T, WALL_H, rot)
            # parapet merlons on the outer edge
            n = int((s1 - s0) // (MERLON[0] + MERLON[1]))
            for k in range(n):
                tt = s0 + (k + .5) * (s1 - s0) / n; ox, oy = dy * (WALL_T / 2 - .3), -dx * (WALL_T / 2 - .3)
                if (X0 + X1) / 2 * 0 == 0:  # outward normal points away from the bailey centre
                    cxm, cym = (X0 + X1) / 2, (Y0 + Y1) / 2; px, py = ax + dx * tt, ay + dy * tt
                    if (px + ox - cxm) ** 2 + (py + oy - cym) ** 2 < (px - ox - cxm) ** 2 + (py - oy - cym) ** 2: ox, oy = -ox, -oy
                cube(bm, ax + dx * tt + ox, ay + dy * tt + oy, WALL_H, MERLON[0], .6, MERLON[2], rot)
mk('curtain_walls', curtain, 'stone')
def tower_mesh(bm, roofs):
    for (x, y) in towers:
        isc = (round(x, 2), round(y, 2)) in corner; R, H = (3.8, 13.0) if isc else (2.9, 10.5)
        if any(abs(x - gx) < 6 and abs(y - gy) < 6 for (gx, gy), _ in gates_m): continue  # the gate towers are the gatehouse's own
        if roofs: cone(bm, x, y, H + 1.0, R + .5, R * 1.9 if isc else R * 1.5, 16)
        else:
            cyl(bm, x, y, 0, R, H, 16); cyl(bm, x, y, H, R + .35, 1.0, 16)
mk('towers', lambda bm: tower_mesh(bm, False), 'stone')
mk('tower_roofs', lambda bm: tower_mesh(bm, True), 'slate')
for (x, y) in towers:
    if not any(abs(x - gx) < 6 and abs(y - gy) < 6 for (gx, gy), _ in gates_m): collider('tower_%d_%d' % (round(x), round(y)), x, y, 7, 7, 13)

# ---------------- the main gatehouse (south): twin D-towers, round-headed passage, portcullis, open oak leaves -------
GH_W, GH_D, GH_H, PASS_W, PASS_H = 10.0, 9.0, 12.0, 4.0, 5.4
GTX = GH_W / 2 + .6  # the D-towers stand clear of the passage
gh = mk('gatehouse', lambda bm: (cube(bm, 0, 1.2, 0, GH_W, GH_D, GH_H), cyl(bm, -GTX, -1.2, 0, 3.4, GH_H + 1, 20), cyl(bm, GTX, -1.2, 0, 3.4, GH_H + 1, 20)), 'stone')
apply_bool(gh, [cutter('pass', lambda bm: arch_cut(bm, 0, 1.2, PASS_W, PASS_H, GH_D + 12, 'y'))])
box_uv(gh, 2.5)
def gh_details(bm):
    for k in range(9):  # merlons on the gatehouse top
        x = -GH_W / 2 + .6 + k * (GH_W - 1.2) / 8
        for y in (1.2 - GH_D / 2 + .3, 1.2 + GH_D / 2 - .3): cube(bm, x, y, GH_H, .9, .6, 1.1)
    for k in range(7):  # machicolation corbels over the passage, outer face
        cube(bm, -3 + k, 1.2 - GH_D / 2 - .35, GH_H - 2.2, .45, .7, 1.0)
    cube(bm, 0, 1.2 - GH_D / 2 - .45, GH_H - 1.2, 7.2, .9, .5)  # the machicolated gallery's floor
    for sx in (-1, 1): cyl(bm, sx * GTX, -1.2, GH_H + 1, 3.75, 1.0, 20)
mk('gatehouse_parapet', gh_details, 'stone')
mk('gatehouse_roofs', lambda bm: [cone(bm, sx * GTX, -1.2, GH_H + 2.0, 4.0, 6.5, 20) for sx in (-1, 1)], 'slate')
def portcullis(bm):  # raised to 3.1 m clear: iron lattice in the passage, 1.0 m behind the outer face
    y, z0 = 1.2 - GH_D / 2 + 1.0, 3.1
    for k in range(7): cube(bm, -PASS_W / 2 + .25 + k * (PASS_W - .5) / 6, y, z0, .12, .12, 2.6)
    for k in range(5): cube(bm, 0, y, z0 + .2 + k * .55, PASS_W - .2, .12, .1)
    for k in range(7): cone(bm, -PASS_W / 2 + .25 + k * (PASS_W - .5) / 6, y, z0 - .3, .09, .3, 6)
mk('portcullis', portcullis, 'iron')
def leaves(bm):  # two oak leaves swung open against the passage walls, inner end
    y = 1.2 + GH_D / 2 - 1.6
    for sx in (-1, 1):
        cube(bm, sx * (PASS_W / 2 - .12), y - 1.0, 0, .14, 2.0, PASS_H - 1.4)
def straps(bm):
    y = 1.2 + GH_D / 2 - 1.6
    for sx in (-1, 1):
        for z in (.6, 1.8, 3.0): cube(bm, sx * (PASS_W / 2 - .2), y - 1.0, z, .04, 2.0, .12)
mk('gate_leaves', leaves, 'oak'); mk('gate_straps', straps, 'iron')
collider('gatehouse_w', -GH_W / 2 + (GH_W - PASS_W) / 4 - 1.2, 0, (GH_W - PASS_W) / 2 + 3.4, GH_D + 2, GH_H)
collider('gatehouse_e', GH_W / 2 - (GH_W - PASS_W) / 4 + 1.2, 0, (GH_W - PASS_W) / 2 + 3.4, GH_D + 2, GH_H)
# banners: two hung on the field face of the gatehouse (2 x 4 m), the canon arms
def banner_quad(name, cx, cy, z_top, w, h, facing_y=-1, rot=None):
    bm = bmesh.new(); v = [bm.verts.new(p) for p in [(-w / 2, 0, -h), (w / 2, 0, -h), (w / 2, 0, 0), (-w / 2, 0, 0)]]; f = bm.faces.new(v)
    uv = bm.loops.layers.uv.verify()
    for l, t in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]): l[uv].uv = t
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); C_MAIN.objects.link(o); me.materials.append(M['banner'])
    o.location = (cx, cy, z_top); o.rotation_euler = (0, 0, rot if rot is not None else (0 if facing_y < 0 else math.pi)); return o
for sx in (-1, 1): banner_quad('banner_gate_' + ('w' if sx < 0 else 'e'), sx * 2.6, 1.2 - GH_D / 2 - .5, GH_H - 1.6, 1.8, 4.2)
anchor('gate_main', 0, 1.2, 0, kind='gate', place=src['place']['id'], tile=[GC, GR], note='centre of the main gate passage (settlement gate x)')
anchor('approach', 0, -30, 0, kind='approach', place=src['place']['id'], note='on the approach road, 30 m outside the gate')
anchor('banner_gate', 0, 1.2 - GH_D / 2 - .6, GH_H - 3.5, kind='banner', arms='delmont')
# the east postern (settlement gate y): a plain round-headed arch through the curtain
for (gx, gy), ax in gates_m:
    if ax == 'y':
        pt = mk('postern', lambda bm: cube(bm, gx, gy, 0, WALL_T + 1.2, 9.2, WALL_H + 1.5), 'stone')
        apply_bool(pt, [cutter('pc', lambda bm: arch_cut(bm, gx, gy, 3.0, 4.2, 6, 'x'))]); box_uv(pt, 2.5)
        anchor('gate_east', gx, gy, 0, kind='gate', place=src['place']['id'], tile=[F['gates'][1][0], F['gates'][1][1]])

# ---------------- the keep: a hall-keep with the great hall inside (civic:keep rect and door) ----------------
K = next(b for b in F['buildings'] if b['kind'] == 'keep')
kx0, ky1 = P(K['tx'], K['ty']); kx1, ky0 = P(K['tx'] + K['tw'], K['ty'] + K['th'])
dx_, dy_ = P(*K['door'])
KW, KT, KH, FLOOR = kx1 - kx0, 1.4, 11.0, 0.6
kcx, kcy = (kx0 + kx1) / 2, (ky0 + ky1) / 2
def keep_shell(bm):
    cube(bm, kcx, ky0 + KT / 2, 0, KW, KT, KH); cube(bm, kcx, ky1 - KT / 2, 0, KW, KT, KH)
    cube(bm, kx0 + KT / 2, kcy, 0, KT, ky1 - ky0 - 2 * KT, KH); cube(bm, kx1 - KT / 2, kcy, 0, KT, ky1 - ky0 - 2 * KT, KH)
    cube(bm, kcx, kcy, 0, KW - 2 * KT, ky1 - ky0 - 2 * KT, FLOOR)  # the raised hall floor (undercroft below)
keep = mk('keep_shell', keep_shell, 'stone')
cuts = [cutter('door', lambda bm: arch_cut(bm, dx_, ky0 + KT / 2, 2.2, 3.8, KT + 2, 'y'))]
for k in range(3):  # tall lancet windows, east and west walls; two in the north gable wall
    yy = ky0 + 3.2 + k * (ky1 - ky0 - 6.4) / 2
    for xx in (kx0 + KT / 2, kx1 - KT / 2): cuts.append(cutter('w', lambda bm, xx=xx, yy=yy: [arch_cut(bm, xx, yy, 1.0, 3.2, KT + 2, 'x'), bmesh.ops.translate(bm, vec=(0, 0, FLOOR + 2.6), verts=bm.verts)]))
for xx in (kcx - 3.2, kcx + 3.2): cuts.append(cutter('wn', lambda bm, xx=xx: [arch_cut(bm, xx, ky1 - KT / 2, 1.0, 3.0, KT + 2, 'y'), bmesh.ops.translate(bm, vec=(0, 0, FLOOR + 3.4), verts=bm.verts)]))
apply_bool(keep, cuts); box_uv(keep, 2.5)
def keep_top(bm):  # parapet merlons and gable walls under a steep roof running east-west
    n = int(KW // 2)
    for k in range(n + 1):
        x = kx0 + .5 + k * (KW - 1) / n
        for y in (ky0 + .3, ky1 - .3): cube(bm, x, y, KH, .9, .6, 1.0)
    cyl(bm, kx1 - .5, ky1 - .5, 0, 2.6, KH + 6.0, 16)  # the stair turret, north-east corner
    cyl(bm, kx1 - .5, ky1 - .5, KH + 6.0, 2.95, .9, 16)
mk('keep_parapet', keep_top, 'stone')
def keep_roof(bm):  # a steep gabled roof inside the parapet: two pitched planes plus gable end triangles
    rw, rh = (ky1 - ky0) - 2 * KT + .4, 5.6; x0r, x1r = kx0 + KT - .2, kx1 - KT + .2; ys, yn = kcy - rw / 2, kcy + rw / 2
    vs = [bm.verts.new(p) for p in [(x0r, ys, KH), (x1r, ys, KH), (x1r, kcy, KH + rh), (x0r, kcy, KH + rh), (x0r, yn, KH), (x1r, yn, KH)]]
    bm.faces.new([vs[0], vs[1], vs[2], vs[3]]); bm.faces.new([vs[3], vs[2], vs[5], vs[4]]); bm.faces.new([vs[0], vs[3], vs[4]]); bm.faces.new([vs[1], vs[5], vs[2]])
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=.18)
mk('keep_roof', keep_roof, 'slate')
cone_obj = mk('turret_roof', lambda bm: cone(bm, kx1 - .5, ky1 - .5, KH + 6.9, 3.2, 5.0, 16), 'slate')
mk('keep_steps', lambda bm: [cube(bm, dx_, ky0 - .4 - k * .45, 0, 3.2, .45, FLOOR - k * .2) for k in range(3)], 'stone')
collider('keep_s_w', (kx0 + dx_ - 1.1) / 2, ky0 + KT / 2, (dx_ - 1.1) - kx0, KT, KH)
collider('keep_s_e', (kx1 + dx_ + 1.1) / 2, ky0 + KT / 2, kx1 - (dx_ + 1.1), KT, KH)
collider('keep_n', kcx, ky1 - KT / 2, KW, KT, KH); collider('keep_w', kx0 + KT / 2, kcy, KT, ky1 - ky0, KH); collider('keep_e', kx1 - KT / 2, kcy, KT, ky1 - ky0, KH)
anchor('keep_door', dx_, ky0 - 1.6, 0, kind='entrance', building='civic:keep', place=src['place']['id'], tile=K['door'], note='outside the keep door (enter: GET /settlement-interior building=civic:keep)')
# ---- the great hall interior: timber roof trusses, dais and high table, long tables and benches, hearth, Delmont banner
IX0, IX1, IY0, IY1 = kx0 + KT, kx1 - KT, ky0 + KT, ky1 - KT
def hall_floor(bm): cube(bm, kcx, kcy, FLOOR - .02, IX1 - IX0, IY1 - IY0, .04)
mk('hall_flagstones', hall_floor, 'flag', uv=1.6)
def ceiling(bm):  # the roof's underside lining between the trusses (so the interior is closed above)
    rw = IY1 - IY0 + .4; rh = 5.6
    vs = [bm.verts.new(p) for p in [(IX0, kcy - rw / 2, KH - .05), (IX1, kcy - rw / 2, KH - .05), (IX1, kcy, KH + rh - .25), (IX0, kcy, KH + rh - .25), (IX0, kcy + rw / 2, KH - .05), (IX1, kcy + rw / 2, KH - .05)]]
    bm.faces.new([vs[3], vs[2], vs[1], vs[0]]); bm.faces.new([vs[4], vs[5], vs[2], vs[3]])
mk('hall_ceiling', ceiling, 'timber', uv=1.0)
def trusses(bm):
    n = 4
    for k in range(n):
        x = IX0 + (k + .5) * (IX1 - IX0) / n; rw = IY1 - IY0
        cube(bm, x, kcy, KH - .5, .35, rw, .4)  # tie beam
        cube(bm, x, kcy, KH - .1, .3, .3, 5.0)  # king post
        for s in (-1, 1):
            L = math.hypot(rw / 2, 5.4); ang = math.atan2(5.4, rw / 2)
            v = cube(bm, 0, 0, -.15, .3, L, .3); bmesh.ops.rotate(bm, verts=v, cent=(0, 0, 0), matrix=Matrix.Rotation(s * ang, 3, 'X'))
            bmesh.ops.translate(bm, vec=(x, kcy - s * rw / 4, KH + 2.6), verts=v)
            for zc in (FLOOR + 3.2,):  # wall posts on stone corbels
                cube(bm, x, kcy + s * (rw / 2 - .2), zc, .3, .3, KH - zc - .3)
    for k in range(2):  # purlins
        for s in (-1, 1): cube(bm, kcx, kcy + s * (1.6 + k * 1.8), KH + 4.6 - k * 1.9, IX1 - IX0, .25, .25)
mk('hall_trusses', trusses, 'timber', uv=1.0)
def furniture(bm):
    dz = FLOOR + .4
    cube(bm, kcx, IY1 - 1.6, FLOOR, IX1 - IX0, 3.2, .4)  # the dais
    cube(bm, kcx, IY1 - 1.7, dz + .72, 6.0, 1.0, .08); [cube(bm, kcx + sx * 2.7, IY1 - 1.7, dz, .12, .9, .72) for sx in (-1, 1)]  # high table
    cube(bm, kcx, IY1 - .7, dz, 1.0, .7, .5); cube(bm, kcx, IY1 - .4, dz + .5, 1.0, .12, 1.4)  # the lord's chair
    for s in (-1, 1):  # two long tables with benches, down the hall
        x = kcx + s * 2.6; y0, y1 = IY0 + 2.0, IY1 - 4.0
        cube(bm, x, (y0 + y1) / 2, FLOOR + .72, 1.0, y1 - y0, .08)
        for yy in (y0 + .4, (y0 + y1) / 2, y1 - .4): cube(bm, x, yy, FLOOR, .9, .12, .72)
        for bx in (-.85, .85): cube(bm, x + bx, (y0 + y1) / 2, FLOOR + .42, .32, y1 - y0, .06); [cube(bm, x + bx, yy, FLOOR, .25, .08, .42) for yy in (y0 + .4, y1 - .4)]
mk('hall_furniture', furniture, 'oak', uv=1.0)
def hearth(bm):  # a hooded fireplace in the west wall
    y = kcy - .5
    cube(bm, IX0 + .45, y - 1.1, FLOOR, .9, .5, 2.0); cube(bm, IX0 + .45, y + 1.1, FLOOR, .9, .5, 2.0)
    v = cube(bm, IX0 + .6, y, FLOOR + 2.0, 1.2, 2.8, 1.4); cube(bm, IX0 + .3, y, FLOOR + 3.4, .6, 1.6, KH - FLOOR - 3.4)
mk('hall_hearth', hearth, 'stone', uv=1.5)
mk('hall_fire', lambda bm: cube(bm, IX0 + .45, kcy - .5, FLOOR, .5, 1.2, .35), 'fire')
banner_quad('banner_hall', kcx, IY1 - .08, KH - 1.2, 2.4, 4.8, facing_y=1)
def hangings(bm):  # red wall hangings either side of the banner
    for sx in (-1, 1): cube(bm, kcx + sx * 3.4, IY1 - .06, FLOOR + 2.6, 1.6, .04, 4.0)
mk('hall_hangings', hangings, 'cloth')
anchor('hall_entry', dx_, IY0 + 1.0, FLOOR, kind='interior', building='civic:keep', note='inside the keep door, great hall')
anchor('hall_dais', kcx, IY1 - 3.6, FLOOR, kind='interior', building='civic:keep', note='before the dais and high table: where the people GET /settlement-interior lists as inside stand')
anchor('hall_hearth', IX0 + 2.2, kcy - .5, FLOOR, kind='interior', building='civic:keep')
anchor('banner_hall', kcx, IY1 - .1, KH - 3.6, kind='banner', arms='delmont')
anchor('courtyard', dx_ - 6.5, 11.0, 0, kind='courtyard', place=src['place']['id'])

# ---------------- the other buildings of the bailey (stone plinth, timber frame, plaster, slate or shingle roofs) -----
def timber_house(name, b, H=4.6, roof='slate'):
    bx0, by1 = P(b['tx'], b['ty']); bx1, by0 = P(b['tx'] + b['tw'], b['ty'] + b['th'])
    w, d = bx1 - bx0, by1 - by0; cx, cy = (bx0 + bx1) / 2, (by0 + by1) / 2; ridge_x = w >= d
    mk(name + '_plinth', lambda bm: cube(bm, cx, cy, 0, w, d, .9), 'stone')
    mk(name + '_walls', lambda bm: cube(bm, cx, cy, .9, w - .2, d - .2, H - .9), 'plaster', uv=2.0)
    def frame(bm):
        for (x, y) in [(bx0 + .1, by0 + .1), (bx1 - .1, by0 + .1), (bx0 + .1, by1 - .1), (bx1 - .1, by1 - .1)]: cube(bm, x, y, .9, .28, .28, H - .9)
        for z in (.9, 2.6, H - .2):
            cube(bm, cx, by0 + .05, z, w, .2, .2); cube(bm, cx, by1 - .05, z, w, .2, .2); cube(bm, bx0 + .05, cy, z, .2, d, .2); cube(bm, bx1 - .05, cy, z, .2, d, .2)
        for k in range(1, int(w // 1.6)):
            x = bx0 + k * w / int(w // 1.6); cube(bm, x, by0 + .03, .9, .18, .18, H - .9); cube(bm, x, by1 - .03, .9, .18, .18, H - .9)
        ddx, ddy = P(*b['door']); cube(bm, ddx, by0 - .02 if abs(ddy - by0) < abs(ddy - by1) else by1 + .02, .9, 1.2, .1, 2.1)
    mk(name + '_frame', frame, 'timber', uv=1.0)
    def rf(bm):
        rh = (min(w, d) / 2) * .9; o = .5
        if ridge_x:
            vs = [bm.verts.new(p) for p in [(bx0 - o, by0 - o, H), (bx1 + o, by0 - o, H), (bx1 + o, cy, H + rh), (bx0 - o, cy, H + rh), (bx0 - o, by1 + o, H), (bx1 + o, by1 + o, H)]]
            bm.faces.new([vs[0], vs[1], vs[2], vs[3]]); bm.faces.new([vs[3], vs[2], vs[5], vs[4]])
        else:
            vs = [bm.verts.new(p) for p in [(bx0 - o, by0 - o, H), (bx0 - o, by1 + o, H), (cx, by1 + o, H + rh), (cx, by0 - o, H + rh), (bx1 + o, by0 - o, H), (bx1 + o, by1 + o, H)]]
            bm.faces.new([vs[0], vs[1], vs[2], vs[3]]); bm.faces.new([vs[3], vs[2], vs[5], vs[4]])
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=.15)
    mk(name + '_roof', rf, roof, uv=1.0)
    def gables(bm):
        rh = (min(w, d) / 2) * .9
        if ridge_x:
            for x in (bx0 + .1, bx1 - .1): bm.faces.new([bm.verts.new((x, by0 + .1, H)), bm.verts.new((x, by1 - .1, H)), bm.verts.new((x, cy, H + rh - .1))])
        else:
            for y in (by0 + .1, by1 - .1): bm.faces.new([bm.verts.new((bx0 + .1, y, H)), bm.verts.new((bx1 - .1, y, H)), bm.verts.new((cx, y, H + rh - .1))])
    mk(name + '_gables', gables, 'plaster', uv=2.0)
    collider(name, cx, cy, w, d, H + 2)
    if b.get('id'): anchor(name + '_door', *P(*b['door']), 0, kind='entrance', building=b['id'])
for i, b in enumerate(F['buildings']):
    if b['kind'] == 'keep': continue
    if b['kind'] == 'well':
        x, y = P(b['tx'] + b['tw'] / 2, b['ty'] + b['th'] / 2)
        mk('well', lambda bm: (cyl(bm, x, y, 0, 1.0, .9, 14), cube(bm, x - .9, y, .9, .15, .15, 1.6), cube(bm, x + .9, y, .9, .15, .15, 1.6)), 'stone', uv=1.0)
        mk('well_roof', lambda bm: cube(bm, x, y, 2.5, 2.4, 1.6, .15), 'timber'); continue
    timber_house(b['kind'] + ('_%d' % i if b['kind'] == 'house' else ''), b, H={'barracks': 5.6, 'stable': 4.4, 'smithy': 4.4}.get(b['kind'], 4.6), roof='slate' if b['kind'] in ('barracks', 'smithy') else 'timber')

# ---------------- lights, world, cameras (the five perspectives) ----------------
sun_d = bpy.data.lights.new('sun', 'SUN'); sun_d.energy = 3.2; sun_d.angle = math.radians(2); sun = bpy.data.objects.new('sun', sun_d); sun.rotation_euler = (math.radians(52), 0, math.radians(-38)); C_CAM.objects.link(sun)
fl = bpy.data.lights.new('hearth_light', 'POINT'); fl.energy = 900; fl.color = (1, .55, .25); fl.shadow_soft_size = .5; flo = bpy.data.objects.new('hearth_light', fl); flo.location = (IX0 + 1.6, kcy - .5, FLOOR + 1.2); C_CAM.objects.link(flo)
for k, yy in enumerate((IY0 + 3, kcy + 1.5, IY1 - 3.5)):  # interior fill: what the windows let in (a render aid, not in the GLB)
    al = bpy.data.lights.new('hall_fill_%d' % k, 'AREA'); al.energy = 260; al.size = 4; al.color = (1, .92, .8); ao = bpy.data.objects.new(al.name, al); ao.location = (kcx, yy, KH - 1.0); C_CAM.objects.link(ao)
world = bpy.data.worlds.new('sky'); scene.world = world; world.use_nodes = True; bgn = world.node_tree.nodes['Background']
grad = world.node_tree.nodes.new('ShaderNodeTexGradient'); tc = world.node_tree.nodes.new('ShaderNodeTexCoord'); ramp = world.node_tree.nodes.new('ShaderNodeValToRGB')
sep = world.node_tree.nodes.new('ShaderNodeSeparateXYZ'); world.node_tree.links.new(tc.outputs['Generated'], sep.inputs[0]); world.node_tree.links.new(sep.outputs['Z'], ramp.inputs['Fac'])
ramp.color_ramp.elements[0].position = .5; ramp.color_ramp.elements[0].color = (.75, .78, .80, 1); ramp.color_ramp.elements[1].color = (.36, .52, .78, 1)
world.node_tree.links.new(ramp.outputs['Color'], bgn.inputs['Color']); bgn.inputs['Strength'].default_value = 1.0
def camera(name, loc, look, lens=35, ortho=None):
    cd = bpy.data.cameras.new(name); cd.lens = lens; cd.clip_end = 2000
    if ortho: cd.type = 'ORTHO'; cd.ortho_scale = ortho
    o = bpy.data.objects.new(name, cd); o.location = loc; C_CAM.objects.link(o)
    d = Vector(look) - Vector(loc); o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); return o
CX, CY = (X0 + X1) / 2, (Y0 + Y1) / 2
CAMS = [
    ('1-atlas', camera('cam_atlas', (CX, CY - 8, 260), (CX, CY - 7.9, 0), ortho=190)),
    ('2-oblique-regional', camera('cam_oblique', (CX - 150, CY - 170, 120), (CX, CY, 4), lens=40)),
    ('3-close-approach', camera('cam_approach', (-3.5, -34, 1.7), (0, 0, 6.5), lens=26)),
    ('4-courtyard-eye-level', camera('cam_courtyard', (dx_ - 6.5, 11.0, 1.7), (dx_ + .5, ky0, 4.4), lens=22)),
    ('5-interior-great-hall', camera('cam_hall', (dx_ + .6, IY0 + .6, FLOOR + 1.65), (kcx, IY1, FLOOR + 2.6), lens=17)),
]
for k, (nm, cam) in enumerate(CAMS): anchor('view_' + nm, *cam.location, kind='camera', view=nm)

# ---------------- stats, save, export ----------------
def tri_count(objs):
    n = 0
    for o in objs:
        if o.type == 'MESH': n += sum(len(p.vertices) - 2 for p in o.data.polygons)
    return n
vis = [o for o in C_MAIN.objects if o.type == 'MESH']
stats = {'buildSeconds': round(time.time() - T0, 2), 'trianglesVisible': tri_count(vis), 'trianglesCollision': tri_count(C_COL.objects), 'objects': len(vis)}
scene['pilot10'] = json.dumps({'sourceFingerprint': src['fingerprint'], 'place': src['place']['id']})
blend = os.path.join(OUT, 'castle-delmont-pilot10.blend'); bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
# GLB: visible geometry + COL_ boxes + ANCHOR_ empties (extras carry the IDs); no images (the page applies CC0 carriers)
for o in bpy.context.view_layer.objects: o.select_set(False)
for o in list(C_MAIN.objects) + list(C_COL.objects) + list(C_ANC.objects): o.select_set(True)
glb = os.path.join(OUT, 'castle-delmont-pilot10.glb'); t1 = time.time()
kw = dict(filepath=glb, export_format='GLB', use_selection=True, export_extras=True, export_yup=True, export_apply=True, export_cameras=False, export_lights=False, export_image_format='NONE', export_materials='EXPORT')
try: bpy.ops.export_scene.gltf(**kw)
except TypeError: kw.pop('export_image_format'); bpy.ops.export_scene.gltf(**kw)
stats['glbSeconds'] = round(time.time() - t1, 2)
json.dump({'pilot': 10, 'status': 'PROVISIONAL - procedural baseline, not approved', 'sourceFingerprint': src['fingerprint'], 'place': src['place'], 'modelSpace': 'metres; origin at the main gate centre on the ground; Blender +Y = into the castle (glTF -Z); +X east', 'tileMetres': TM, 'anchors': ANCH, 'collision': COLS, 'stats': stats}, open(os.path.join(OUT, 'anchors.json'), 'w'), indent=1)
print('PILOT10', json.dumps(stats))
# ---------------- renders (Eevee) ----------------
if RES:
    W, H = map(int, RES.split('x')); r = scene.render
    r.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in r.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
    r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
    try: scene.eevee.taa_render_samples = 32
    except Exception: pass
    scene.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in scene.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Filmic'
    scene.view_settings.exposure = -0.9
    try: scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    r.use_stamp = True; r.use_stamp_note = True; r.use_stamp_date = r.use_stamp_time = r.use_stamp_render_time = r.use_stamp_frame = r.use_stamp_scene = r.use_stamp_camera = r.use_stamp_filename = r.use_stamp_lens = False
    r.use_stamp_memory = r.use_stamp_hostname = r.use_stamp_marker = r.use_stamp_sequencer_strip = r.use_stamp_frame_range = False
    r.stamp_font_size = max(14, H // 32); r.stamp_background = (0, 0, 0, .7)
    os.makedirs(os.path.join(OUT, 'renders'), exist_ok=True); stats['renders'] = {}
    for nm, cam in CAMS:
        scene.camera = cam
        r.stamp_note_text = 'MODEL RENDER (Blender Eevee, PROCEDURAL geometry) - not a live screenshot - Castle Delmont pilot #10 - view %s - PROVISIONAL' % nm
        r.filepath = os.path.join(OUT, 'renders', nm + '.png'); t2 = time.time(); bpy.ops.render.render(write_still=True); stats['renders'][nm] = round(time.time() - t2, 2)
    json.dump(stats, open(os.path.join(OUT, 'render-stats.json'), 'w'), indent=1)
    print('PILOT10_RENDER', json.dumps(stats['renders']))
