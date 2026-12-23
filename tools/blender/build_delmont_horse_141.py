# Headless Blender 5.3.1 build script: Delmont Realistic Warhorse (delmont_horse_realistic.glb)
# Reuses CC0 1.0 riggedHorse.blend (OpenGameArt 'Rigged Horse'), fixes the double-scale bug and
# keeps mane (BezierCurve.005), tail (BezierCurve), and eyes (Sphere/Sphere.002) aligned with the
# body (Plane). Normalizes ear-tip height to ~1.95m (withers ~1.58m), builds a sculpted curved
# draped heraldic caparison (bmesh cloth arching over barrel with soft pleated folds, argent +
# fess sable + oxblood trim), carved medieval war-saddle (pommel, cantle, padded skirts), girth,
# breastplate, forged iron stirrups, curved tube leather reins, and exact SaddleSeat empty anchor.
#
# Joins static tack pieces by material for minimal draw calls.
#
# Run (via shared heavy gate):
#   blender -b --factory-startup --python tools/blender/build_delmont_horse_141.py -- <riggedHorse.blend> <out.glb>
import sys
import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
if len(args) < 2:
    raise SystemExit("Usage: blender -b --python build_delmont_horse_141.py -- <riggedHorse.blend> <out.glb>")
SRC_BLEND, OUT_GLB = os.path.abspath(args[0]), os.path.abspath(args[1])
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=SRC_BLEND)

if bpy.context.object and bpy.context.object.mode != "OBJECT":
    try:
        bpy.ops.object.mode_set(mode="OBJECT")
    except Exception:
        pass

# Keep only mesh & armature objects; strip lights/cameras/empties
for obj in list(bpy.data.objects):
    if obj.type not in ("MESH", "ARMATURE"):
        bpy.data.objects.remove(obj, do_unlink=True)

meshes = [o for o in bpy.data.objects if o.type == "MESH"]
if not meshes:
    raise RuntimeError("No mesh found in " + SRC_BLEND)

def world_bbox(objs):
    bpy.context.view_layer.update()
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            mn.x = min(mn.x, wc.x); mn.y = min(mn.y, wc.y); mn.z = min(mn.z, wc.z)
            mx.x = max(mx.x, wc.x); mx.y = max(mx.y, wc.y); mx.z = max(mx.z, wc.z)
    return mn, mx

# Measure original horse body (primary mesh 'Plane', fallback largest mesh)
body_obj = bpy.data.objects.get("Plane") or max(meshes, key=lambda o: len(o.data.vertices))
armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]
arm = armatures[0] if armatures else None

# Parent any unparented hair/eye meshes to a temporary root empty so ALL parts transform ONCE identically
mn, mx = world_bbox(meshes)
height = max(0.001, mx.z - mn.z)
target_height = 1.95
scale_f = target_height / height
cx, cy = (mn.x + mx.x) * 0.5, (mn.y + mx.y) * 0.5

norm_matrix = Matrix.Translation((-cx * scale_f, -cy * scale_f, -mn.z * scale_f)) @ Matrix.Scale(scale_f, 4)

# Bake clean world transform ONCE into every top-level object (no double-scaling!)
def select_only(objs):
    for ob in bpy.data.objects:
        ob.select_set(False)
    for ob in objs:
        ob.select_set(True)
    if objs:
        bpy.context.view_layer.objects.active = objs[0]

# Parent loose hair/eyes safely to normalized space by applying matrix directly
for o in list(bpy.data.objects):
    if o.parent is None:
        o.matrix_world = norm_matrix @ o.matrix_world

bpy.context.view_layer.update()

# Apply transforms cleanly on meshes without arm first, then scale armature once
def safe_apply(obj, loc=False, rot=False, scl=False):
    select_only([obj])
    try:
        bpy.ops.object.transform_apply(location=loc, rotation=rot, scale=scl)
    except Exception:
        pass

for o in meshes:
    if o.parent is None:
        safe_apply(o, loc=True, rot=False, scl=True)

bpy.context.view_layer.update()
mn, mx = world_bbox([body_obj])
body_len = mx.y - mn.y
body_h = mx.z - mn.z
mid_x = (mn.x + mx.x) * 0.5

# Determine forward direction from eye sphere bounding-box centers (NOT matrix_world.translation after apply!)
eyes = [o for o in meshes if "sphere" in o.name.lower()]
def obj_center(o):
    mn_o, mx_o = world_bbox([o])
    return (mn_o + mx_o) * 0.5
eye_centers = [obj_center(o) for o in eyes]
eye_y = sum(c.y for c in eye_centers) / max(1, len(eye_centers)) if eye_centers else mn.y + body_len * 0.1
eye_z = sum(c.z for c in eye_centers) / max(1, len(eye_centers)) if eye_centers else mn.z + body_h * 0.78
fwd_sign = -1.0 if eye_y < (mn.y + mx.y) * 0.5 else 1.0  # -1 means nose points along -Y (glTF +Z)
try:
    body_obj.data.validate(clean_customdata=False)
except Exception:
    pass

# Sample actual horse spine/barrel height at saddle position by inspecting body vertices
bm_body = bmesh.new()
depsgraph = bpy.context.evaluated_depsgraph_get()
eval_body = body_obj.evaluated_get(depsgraph)
bm_body.from_mesh(eval_body.to_mesh())
mw = body_obj.matrix_world
world_verts = [mw @ v.co for v in bm_body.verts]
bm_body.free()
eval_body.to_mesh_clear()

# Locate saddle center slightly behind withers toward center of back
saddle_y = (mn.y + mx.y) * 0.5 - fwd_sign * body_len * 0.02

def sample_slice(y_pos, half_band=0.14):
    band = [v for v in world_verts if abs(v.y - y_pos) <= half_band and v.z > mn.z + body_h * 0.35]
    if not band:
        return mid_x, mn.z + body_h * 0.62, 0.27, mn.z + body_h * 0.42
    top_z = max(v.z for v in band)
    mid_band = [v for v in band if v.z < top_z - 0.06 and v.z > top_z - 0.55]
    half_w = max((abs(v.x - mid_x) for v in mid_band), default=0.26)
    belly_z = min((v.z for v in band), default=mn.z + body_h * 0.42)
    return mid_x, top_z, min(0.36, max(0.20, half_w)), belly_z

_, back_top_z, barrel_hw, belly_z = sample_slice(saddle_y, 0.18)
print(f"[build_delmont_horse_141] normalized body: len={body_len:.2f}m h={body_h:.2f}m fwd={fwd_sign} saddle_y={saddle_y:.2f} back_top={back_top_z:.2f} barrel_hw={barrel_hw:.2f} belly_z={belly_z:.2f}")

# Materials
def make_pbr(name, color, roughness=0.55, metallic=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat

coat_mat = make_pbr("DelmontHorseCoat", (0.145, 0.082, 0.050), roughness=0.54, metallic=0.02)
mane_mat = make_pbr("DelmontHorseMane", (0.045, 0.032, 0.026), roughness=0.72, metallic=0.0)
eye_mat = make_pbr("DelmontHorseEye", (0.03, 0.025, 0.02), roughness=0.08, metallic=0.0)
leather_mat = make_pbr("SaddleLeather", (0.16, 0.072, 0.032), roughness=0.44, metallic=0.05)
dark_leather = make_pbr("BridleLeather", (0.09, 0.042, 0.020), roughness=0.42, metallic=0.06)
iron_mat = make_pbr("TackSteel", (0.70, 0.74, 0.79), roughness=0.28, metallic=0.92)
cloth_silver = make_pbr("DelmontCaparisonArgent", (0.84, 0.81, 0.74), roughness=0.84, metallic=0.0)
cloth_sable = make_pbr("DelmontCaparisonSable", (0.075, 0.088, 0.11), roughness=0.88, metallic=0.0)
oxblood_trim = make_pbr("DelmontOxbloodTrim", (0.38, 0.07, 0.075), roughness=0.78, metallic=0.0)
gold_mat = make_pbr("DelmontTackGold", (0.74, 0.58, 0.25), roughness=0.32, metallic=0.86)

body_obj.data.materials.clear()
body_obj.data.materials.append(coat_mat)
for o in meshes:
    nm = o.name.lower()
    if "bezier" in nm:
        o.data.materials.clear()
        o.data.materials.append(mane_mat)
    elif "sphere" in nm:
        o.data.materials.clear()
        o.data.materials.append(eye_mat)

# Gentle decimate on very dense hair curves so horse stays ~14k tris total
for o in meshes:
    tris = sum(max(1, len(p.vertices) - 2) for p in o.data.polygons)
    cap = 9000 if o == body_obj else (2200 if "bezier" in o.name.lower() else 400)
    if tris > cap:
        mod = o.modifiers.new("OptDecimate", "DECIMATE")
        mod.ratio = max(0.12, cap / tris)
        bpy.context.view_layer.objects.active = o
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception:
            pass

# Smooth shading on horse body/hair/eyes
for o in meshes:
    for p in o.data.polygons:
        p.use_smooth = True

tack_objs = []

def add_beveled_box(name, loc, scale, rot=(0, 0, 0), mat=leather_mat, segs=2):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = min(scale) * 0.20
    bev.segments = segs
    bpy.ops.object.modifier_apply(modifier=bev.name)
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.materials.append(mat)
    tack_objs.append(obj)
    return obj

# --- 1. SCULPTED DRAPED HERALDIC CAPARISON (curved barrel-hugging cloth w/ natural pleats!) ---
def build_draped_caparison(name, y_front, y_back, drop=0.48, extra_out=0.022, z_start=0.0):
    bm = bmesh.new()
    ny, nu = 16, 18
    grid = []
    for iy in range(ny + 1):
        ty = iy / ny
        yy = y_front + (y_back - y_front) * ty
        # Sample real barrel curve at this longitudinal slice
        _, z_top, hw, _ = sample_slice(yy, 0.16)
        hw = hw + extra_out
        # Slight drape flare toward hem + gentle vertical cloth pleats
        row = []
        for iu in range(nu + 1):
            u = (iu / nu) * 2.0 - 1.0  # -1 left hem, 0 spine, +1 right hem
            au = abs(u)
            sgn = -1.0 if u < 0 else (1.0 if u > 0 else 0.0)
            pleat = math.sin(ty * math.pi * 6.0) * 0.012 * (au ** 1.4)
            # Rounded arch over spine transitioning smoothly into vertical draped flank skirt
            if au < 0.42:
                ang = (au / 0.42) * (math.pi * 0.46)
                x = mid_x + sgn * math.sin(ang) * hw * 0.94
                z = z_top + 0.018 - (1.0 - math.cos(ang)) * 0.24
            else:
                dt = (au - 0.42) / 0.58
                x = mid_x + sgn * (hw * 0.94 + dt * 0.045 + pleat)
                # Subtle scalloped lower edge
                scallop = -0.028 * math.sin(ty * math.pi * 4.0) * (dt ** 1.8)
                z = (z_top + 0.018 - 0.24) - dt * drop + scallop
            z += z_start
            row.append(bm.verts.new((x, yy, z)))
        grid.append(row)
    bm.verts.ensure_lookup_table()
    # Assign Delmont heraldic stripes cleanly by vertical band (argent, fess sable, oxblood trim)
    for iy in range(ny):
        for iu in range(nu):
            v00, v01 = grid[iy][iu], grid[iy][iu + 1]
            v11, v10 = grid[iy + 1][iu + 1], grid[iy + 1][iu]
            f = bm.faces.new((v00, v01, v11, v10))
            f.smooth = True
            u_mid = abs(((iu + 0.5) / nu) * 2.0 - 1.0)
            if u_mid > 0.92:
                f.material_index = 2  # oxblood border
            elif 0.62 <= u_mid <= 0.80:
                f.material_index = 1  # sable fess
            else:
                f.material_index = 0  # argent field
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(cloth_silver)
    obj.data.materials.append(cloth_sable)
    obj.data.materials.append(oxblood_trim)
    # Give real fabric thickness
    sol = obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.014
    sol.offset = 1.0
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=sol.name)
    tack_objs.append(obj)
    return obj

y_front_cap = saddle_y + fwd_sign * 0.44
y_back_cap = saddle_y - fwd_sign * 0.62
build_draped_caparison("Tack_Caparison", y_front_cap, y_back_cap, drop=0.44, extra_out=0.025)

# --- 2. SCULPTED MEDIEVAL WAR-SADDLE (curved seat, high pommel & cantle, leather skirts) ---
seat_z = back_top_z + 0.045
add_beveled_box("Tack_SaddleSeat", (mid_x, saddle_y, seat_z), (0.38, 0.52, 0.08), mat=leather_mat)
# Cantle & Pommel tilted naturally to cradle rider
add_beveled_box("Tack_SaddlePommel", (mid_x, saddle_y + fwd_sign * 0.25, seat_z + 0.13), (0.34, 0.085, 0.21), rot=(fwd_sign * 0.28, 0, 0), mat=leather_mat)
add_beveled_box("Tack_SaddleCantle", (mid_x, saddle_y - fwd_sign * 0.25, seat_z + 0.15), (0.40, 0.095, 0.24), rot=(-fwd_sign * 0.28, 0, 0), mat=leather_mat)
# Gold boss studs along pommel/cantle rim
for sx in (-0.14, 0.0, 0.14):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=0.016, location=(mid_x + sx, saddle_y - fwd_sign * 0.29, seat_z + 0.23))
    st = bpy.context.active_object
    st.name = f"Tack_CantleStud_{sx}"
    st.data.materials.append(gold_mat)
    tack_objs.append(st)

# Curved barrel-conforming leather saddle flaps (replaces boxy beveled rectangles!) + stirrups
def build_curved_skirt(sx):
    bm = bmesh.new()
    ny, nz = 8, 8
    grid = []
    for iz in range(nz + 1):
        tz = iz / nz  # 0 top (near seat edge), 1 bottom (over caparison)
        row = []
        for iy in range(ny + 1):
            ty = (iy / ny) * 2.0 - 1.0  # -1 back, +1 front
            yy = saddle_y + ty * (0.20 - 0.03 * tz) + fwd_sign * 0.015 * tz
            # Smooth teardrop rounding on lower corners
            edge_curve = math.sqrt(max(0.05, 1.0 - (ty * 0.88) ** 2))
            z = (seat_z - 0.02) - tz * 0.30 * (0.72 + 0.28 * edge_curve)
            x = mid_x + sx * (0.19 + math.sin(tz * math.pi * 0.56) * (barrel_hw - 0.165) + 0.012)
            row.append(bm.verts.new((x, yy, z)))
        grid.append(row)
    for iz in range(nz):
        for iy in range(ny):
            f = bm.faces.new((grid[iz][iy], grid[iz][iy + 1], grid[iz + 1][iy + 1], grid[iz + 1][iy]))
            f.smooth = True
    mesh = bpy.data.meshes.new(f"Tack_SaddleSkirt_{sx}")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(f"Tack_SaddleSkirt_{sx}", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(leather_mat)
    sol = obj.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.016
    sol.offset = sx * 1.0
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=sol.name)
    tack_objs.append(obj)

for sx in (-1, 1):
    build_curved_skirt(sx)
    # Stirrup leathers hang from the saddle bar, angled outward so each iron clears the barrel & caparison and the rider's
    # legs can straddle OUTSIDE the horse (rider legs are shorter, so leathers are shortened too).
    top_x = mid_x + sx * (barrel_hw - 0.01)
    iron_x = mid_x + sx * (barrel_hw + 0.105)
    iron_z = seat_z - 0.47
    strap_top_z = seat_z - 0.14
    strap_bot_z = iron_z + 0.07
    strap_len = math.hypot(iron_x - top_x, strap_top_z - strap_bot_z)
    tilt = math.atan2(abs(iron_x - top_x), strap_top_z - strap_bot_z)
    add_beveled_box(f"Tack_StirrupStrap_{sx}", ((top_x + iron_x) * 0.5, saddle_y + fwd_sign * 0.03, (strap_top_z + strap_bot_z) * 0.5), (0.018, 0.034, strap_len), rot=(0, -sx * tilt, 0), mat=dark_leather)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.070, minor_radius=0.012, location=(iron_x, saddle_y + fwd_sign * 0.03, iron_z), rotation=(0, math.pi * 0.5, 0))
    ir = bpy.context.active_object
    ir.name = f"Tack_Stirrup_{sx}"
    ir.data.materials.append(iron_mat)
    tack_objs.append(ir)
    # Exact foot-tread anchor (ball of boot rests on the inner bottom of the iron) so Three.js can IK each boot into its stirrup
    sa = bpy.data.objects.new("StirrupAnchor_" + ("pos" if sx > 0 else "neg"), None)
    sa.location = (iron_x, saddle_y + fwd_sign * 0.03, iron_z - 0.055)
    bpy.context.collection.objects.link(sa)

# --- 3. GIRTH, BREASTPLATE, BRIDLE & CURVED LEATHER REINS (tubes via curves!) ---
def add_tube(name, pts, radius=0.014, mat=dark_leather):
    curve_data = bpy.data.curves.new(name + "_curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = 3
    curve_data.resolution_u = 8
    spline = curve_data.splines.new("POLY")
    spline.points.add(len(pts) - 1)
    for idx, p in enumerate(pts):
        spline.points[idx].co = (p[0], p[1], p[2], 1.0)
    cobj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(cobj)
    select_only([cobj])
    bpy.ops.object.convert(target="MESH")
    mobj = bpy.context.active_object
    mobj.data.materials.append(mat)
    for p in mobj.data.polygons:
        p.use_smooth = True
    tack_objs.append(mobj)
    return mobj

# Girth band hugging underside of barrel
girth_y = saddle_y + fwd_sign * 0.14
girth_pts = []
for i in range(13):
    ang = math.pi * (i / 12.0)  # 0 right flank -> pi/2 belly -> pi left flank
    gx = mid_x + math.cos(ang) * (barrel_hw + 0.032)
    gz = (seat_z - 0.22) - math.sin(ang) * max(0.28, (seat_z - 0.22) - (belly_z - 0.02))
    girth_pts.append((gx, girth_y, gz))
add_tube("Tack_Girth", girth_pts, radius=0.022, mat=dark_leather)

# Breastplate collar hugging the lower breast/pectorals (sampled from actual chest vertices — never bowing out beside the neck!)
breast_z = seat_z - 0.38
chest_y = saddle_y + fwd_sign * 0.46
_, _, chest_hw, _ = sample_slice(chest_y, 0.12)
chest_hw = min(0.21, max(0.14, chest_hw * 0.72))
chest_pts = []
for i in range(11):
    u = (i / 10.0) * 2.0 - 1.0  # -1 left flank -> 0 front breastbone -> +1 right flank
    au = abs(u)
    cx_pt = mid_x + u * ((1 - au) * chest_hw + au * (barrel_hw + 0.022))
    cy_pt = chest_y + fwd_sign * (1 - au * au) * 0.16 - fwd_sign * (au ** 1.6) * 0.32
    cz_pt = breast_z + (au ** 1.5) * 0.16
    chest_pts.append((cx_pt, cy_pt, cz_pt))
add_tube("Tack_Breastplate", chest_pts, radius=0.015, mat=dark_leather)

# Head position from eye sphere bbox centers — measure real muzzle width so bridle/reins hug cheeks cleanly!
head_x = mid_x
head_y = eye_y + fwd_sign * 0.13
head_z = eye_z - 0.13
muzzle_band = [v for v in world_verts if abs(v.y - head_y) < 0.10 and abs(v.z - head_z) < 0.12]
muzzle_hw = min(0.082, max(0.052, max((abs(v.x - mid_x) for v in muzzle_band), default=0.065)))
bit_x = muzzle_hw + 0.010
bit_y = head_y + fwd_sign * 0.03
bit_z = head_z - 0.035

noseband_pts = [
    (head_x - bit_x, head_y, head_z),
    (head_x - bit_x * 0.72, head_y + fwd_sign * 0.045, head_z - 0.035),
    (head_x, head_y + fwd_sign * 0.055, head_z - 0.042),
    (head_x + bit_x * 0.72, head_y + fwd_sign * 0.045, head_z - 0.035),
    (head_x + bit_x, head_y, head_z),
    (head_x + bit_x * 0.78, head_y - fwd_sign * 0.03, head_z + 0.042),
    (head_x, head_y - fwd_sign * 0.04, head_z + 0.052),
    (head_x - bit_x * 0.78, head_y - fwd_sign * 0.03, head_z + 0.042),
    (head_x - bit_x, head_y, head_z),
]
add_tube("Tack_Noseband", noseband_pts, radius=0.011, mat=dark_leather)

# Cheek straps rising from bit rings up behind ears (poll)
poll_y = eye_y - fwd_sign * 0.07
poll_z = eye_z + 0.11
poll_hw = min(0.088, muzzle_hw + 0.012)
headstall_pts = [
    (head_x - bit_x, bit_y, bit_z),
    (head_x - poll_hw, eye_y, eye_z + 0.02),
    (head_x - poll_hw * 0.75, poll_y, poll_z),
    (head_x, poll_y, poll_z + 0.025),
    (head_x + poll_hw * 0.75, poll_y, poll_z),
    (head_x + poll_hw, eye_y, eye_z + 0.02),
    (head_x + bit_x, bit_y, bit_z),
]
add_tube("Tack_Headstall", headstall_pts, radius=0.010, mat=dark_leather)

# Forged steel bit rings + smooth 11-point catenary leather reins hugging neck to pommel/hands (zero outward bowing!)
for sx in (-1, 1):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.020, minor_radius=0.0045, location=(head_x + sx * (bit_x + 0.004), bit_y, bit_z), rotation=(0, math.pi * 0.5, 0))
    br = bpy.context.active_object
    br.name = f"Tack_BitRing_{sx}"
    br.data.materials.append(iron_mat)
    tack_objs.append(br)
    p0 = Vector((head_x + sx * (bit_x + 0.006), bit_y - fwd_sign * 0.01, bit_z - 0.005))
    p2 = Vector((mid_x + sx * 0.105, saddle_y + fwd_sign * 0.23, seat_z + 0.175))
    rein_pts = []
    for k in range(11):
        u = k / 10.0
        pt = p0.lerp(p2, u)
        # Gentle neck clearance (+0.022m at mid-neck) and natural gravity catenary sag (-0.055m)
        neck_clear = math.sin(u * math.pi) * 0.022
        sag = math.sin(u * math.pi) * 0.055
        pt.x += sx * neck_clear
        pt.z -= sag
        rein_pts.append((pt.x, pt.y, pt.z))
    add_tube(f"Tack_Rein_{sx}", rein_pts, radius=0.0095, mat=dark_leather)

# Exact SaddleSeat empty (Three.js reads this world position for seated rider pelvis!)
seat_empty = bpy.data.objects.new("SaddleSeat", None)
seat_empty.location = (mid_x, saddle_y, seat_z + 0.03)
bpy.context.collection.objects.link(seat_empty)

# Keep only clean single-material merged tack groups (slashes draw calls to ~4 tack draws!)
bpy.ops.object.select_all(action="DESELECT")
by_mat = {}
for o in tack_objs:
    # Keep multi-material caparison standalone
    if len(o.data.materials) > 1:
        continue
    mname = o.data.materials[0].name if o.data.materials else "default"
    by_mat.setdefault(mname, []).append(o)

for mname, group in by_mat.items():
    if len(group) > 1:
        select_only(group)
        bpy.ops.object.join()
        bpy.context.active_object.name = f"TackMerged_{mname}"

bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    export_apply=True,
    export_yup=True,
    export_animations=False,
    export_skins=True,
    export_lights=False,
    export_cameras=False,
)
final_mn, final_mx = world_bbox([body_obj])
print(f"[build_delmont_horse_141] exported {OUT_GLB} (size={os.path.getsize(OUT_GLB)} bytes, final_h={final_mx.z - final_mn.z:.2f}m, final_len={final_mx.y - final_mn.y:.2f}m)")
