# Headless Blender 5.3.1 build script: Delmont Realistic Horse (delmont_horse_realistic.glb)
# Reuses CC0 1.0 riggedHorse.blend (OpenGameArt 'Rigged Horse'), normalizes height to ~1.62m
# at the withers, adds sculpted leather saddle (pommel, cantle, skirts, girth), iron stirrups,
# bridle/reins, breastplate harness, House Delmont heraldic caparison (argent, fess sable, crescent),
# and a SaddleSeat empty anchor for natural rider mounting.
#
# Run (via shared heavy gate):
#   blender -b --factory-startup --python tools/blender/build_delmont_horse_141.py -- <riggedHorse.blend> <out.glb>
import sys
import os
import math
import bpy
import bmesh
from mathutils import Vector

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
if len(args) < 2:
    raise SystemExit("Usage: blender -b --python build_delmont_horse_141.py -- <riggedHorse.blend> <out.glb>")
SRC_BLEND, OUT_GLB = os.path.abspath(args[0]), os.path.abspath(args[1])
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=SRC_BLEND)

# Keep only mesh & armature objects; strip stray lights/cameras/empties
for obj in list(bpy.data.objects):
    if obj.type not in ("MESH", "ARMATURE"):
        bpy.data.objects.remove(obj, do_unlink=True)

meshes = [o for o in bpy.data.objects if o.type == "MESH"]
if not meshes:
    raise RuntimeError("No mesh found in " + SRC_BLEND)

# Measure world-space bounding box of horse mesh
bpy.context.view_layer.update()
mins = [Vector((1e9, 1e9, 1e9))]
maxs = [Vector((-1e9, -1e9, -1e9))]
for o in meshes:
    for c in o.bound_box:
        wc = o.matrix_world @ Vector(c)
        mins[0].x = min(mins[0].x, wc.x)
        mins[0].y = min(mins[0].y, wc.y)
        mins[0].z = min(mins[0].z, wc.z)
        maxs[0].x = max(maxs[0].x, wc.x)
        maxs[0].y = max(maxs[0].y, wc.y)
        maxs[0].z = max(maxs[0].z, wc.z)

mn, mx = mins[0], maxs[0]
height = max(0.001, mx.z - mn.z)
target_height = 1.95  # ear tip ~1.95m, withers ~1.58m
scale_f = target_height / height
cx, cy = (mn.x + mx.x) * 0.5, (mn.y + mx.y) * 0.5

armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]
roots = armatures if armatures else meshes
for r in roots:
    if r.parent is None:
        r.location.x -= cx
        r.location.y -= cy
        r.location.z -= mn.z
        r.scale *= scale_f

# Leave any non-OBJECT mode safely in headless Blender 5.3.1
if bpy.context.object and bpy.context.object.mode != "OBJECT":
    try:
        bpy.ops.object.mode_set(mode="OBJECT")
    except Exception:
        pass

def select_only(objs):
    for ob in bpy.data.objects:
        ob.select_set(False)
    for ob in objs:
        ob.select_set(True)
    if objs:
        bpy.context.view_layer.objects.active = objs[0]

def safe_apply_transform(objs, loc=False, rot=False, scl=False):
    select_only(objs)
    try:
        bpy.ops.object.transform_apply(location=loc, rotation=rot, scale=scl)
    except Exception:
        pass

# Normalize using parent-less root transform directly (no fragile context ops)
for r in roots:
    if r.parent is None:
        r.location.x -= cx
        r.location.y -= cy
        r.location.z -= mn.z
        r.scale *= scale_f

bpy.context.view_layer.update()
safe_apply_transform(list(bpy.data.objects), loc=True, rot=False, scl=True)
bpy.context.view_layer.update()

# Re-measure normalized bounds
mn = Vector((1e9, 1e9, 1e9))
mx = Vector((-1e9, -1e9, -1e9))
for o in meshes:
    for c in o.bound_box:
        wc = o.matrix_world @ Vector(c)
        for i in range(3):
            mn[i] = min(mn[i], wc[i])
            mx[i] = max(mx[i], wc[i])

# Detect forward axis (horse is longer along X or Y)
len_x, len_y = mx.x - mn.x, mx.y - mn.y
if len_x > len_y:
    for r in roots:
        if r.parent is None:
            r.rotation_euler.z += math.pi * 0.5
    bpy.context.view_layer.update()
    safe_apply_transform(list(bpy.data.objects), loc=False, rot=True, scl=False)
    bpy.context.view_layer.update()
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for o in meshes:
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            for i in range(3):
                mn[i] = min(mn[i], wc[i])
                mx[i] = max(mx[i], wc[i])

body_len = mx.y - mn.y
body_h = mx.z - mn.z
withers_z = mn.z + body_h * 0.72
mid_x = (mn.x + mx.x) * 0.5
saddle_y = (mn.y + mx.y) * 0.5 + body_len * 0.02

# Helper materials (rich dark bay coat if untextured, oiled leather, steel, Delmont heraldic cloth)
def make_pbr(name, color, roughness=0.5, metallic=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat

# Ensure horse coat material has realistic dark-bay PBR response
coat_mat = make_pbr("DelmontHorseCoat", (0.14, 0.085, 0.055), roughness=0.56, metallic=0.0)
for o in meshes:
    if not o.data.materials:
        o.data.materials.append(coat_mat)
    else:
        for m in o.data.materials:
            if m and m.use_nodes:
                bsdf = m.node_tree.nodes.get("Principled BSDF")
                if bsdf and not bsdf.inputs["Base Color"].is_linked:
                    c = bsdf.inputs["Base Color"].default_value
                    # Darken overly bright placeholder coats toward rich medieval warhorse bay
                    if c[0] > 0.65 and c[1] > 0.65 and c[2] > 0.65:
                        bsdf.inputs["Base Color"].default_value = (0.16, 0.095, 0.06, 1.0)
                    bsdf.inputs["Roughness"].default_value = min(0.68, max(0.45, bsdf.inputs["Roughness"].default_value))

# Decimate overly dense horse mesh gently to stay real-time friendly (~12k tris)
for o in meshes:
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if tris > 14000:
        mod = o.modifiers.new("OptDecimate", "DECIMATE")
        mod.ratio = max(0.18, 12000.0 / tris)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=mod.name)

leather_mat = make_pbr("SaddleLeather", (0.16, 0.075, 0.035), roughness=0.46, metallic=0.04)
iron_mat = make_pbr("TackSteel", (0.68, 0.72, 0.77), roughness=0.32, metallic=0.9)
cloth_dark = make_pbr("DelmontCaparisonSable", (0.09, 0.11, 0.14), roughness=0.84, metallic=0.0)
cloth_silver = make_pbr("DelmontCaparisonArgent", (0.82, 0.80, 0.74), roughness=0.82, metallic=0.0)
oxblood_trim = make_pbr("DelmontOxbloodTrim", (0.36, 0.08, 0.08), roughness=0.78, metallic=0.0)

tack_objs = []

def add_beveled_box(name, loc, scale, rot=(0, 0, 0), mat=leather_mat):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = min(scale) * 0.18
    bev.segments = 2
    bpy.ops.object.modifier_apply(modifier=bev.name)
    obj.data.materials.append(mat)
    tack_objs.append(obj)
    return obj

# 1. Saddle seat, high medieval war-cantle & pommel, padded skirts
seat_z = withers_z - 0.02
add_beveled_box("Tack_SaddleSeat", (mid_x, saddle_y, seat_z + 0.03), (0.42, 0.56, 0.09), mat=leather_mat)
add_beveled_box("Tack_SaddlePommel", (mid_x, saddle_y - 0.27, seat_z + 0.14), (0.34, 0.09, 0.20), rot=(-0.22, 0, 0), mat=leather_mat)
add_beveled_box("Tack_SaddleCantle", (mid_x, saddle_y + 0.28, seat_z + 0.16), (0.40, 0.10, 0.24), rot=(0.24, 0, 0), mat=leather_mat)
for sx in (-1, 1):
    add_beveled_box(f"Tack_SaddleSkirt_{sx}", (mid_x + sx * 0.25, saddle_y + 0.01, seat_z - 0.18), (0.06, 0.52, 0.42), rot=(0, sx * 0.18, 0), mat=leather_mat)
    # Stirrup leather strap + forged iron stirrup
    add_beveled_box(f"Tack_StirrupStrap_{sx}", (mid_x + sx * 0.30, saddle_y + 0.02, seat_z - 0.44), (0.028, 0.045, 0.50), rot=(0, sx * 0.06, 0), mat=leather_mat)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.075, minor_radius=0.014, location=(mid_x + sx * 0.32, saddle_y + 0.02, seat_z - 0.70), rotation=(0, math.pi * 0.5, 0))
    st = bpy.context.active_object
    st.name = f"Tack_Stirrup_{sx}"
    st.data.materials.append(iron_mat)
    tack_objs.append(st)

# 2. Girth strap under barrel + chest breastplate
add_beveled_box("Tack_Girth", (mid_x, saddle_y - 0.06, seat_z - 0.34), (0.58, 0.07, 0.62), mat=leather_mat)
add_beveled_box("Tack_Breastplate", (mid_x, saddle_y - 0.58, seat_z - 0.14), (0.54, 0.06, 0.08), rot=(0.2, 0, 0), mat=leather_mat)

# 3. Saddlecloth / House Delmont heraldic caparison (argent + fess sable + oxblood border)
for sx in (-1, 1):
    add_beveled_box(f"Tack_Caparison_Upper_{sx}", (mid_x + sx * 0.28, saddle_y + 0.12, seat_z - 0.22), (0.035, 0.92, 0.34), rot=(0, sx * 0.10, 0), mat=cloth_silver)
    add_beveled_box(f"Tack_Caparison_Fess_{sx}", (mid_x + sx * 0.295, saddle_y + 0.12, seat_z - 0.36), (0.032, 0.93, 0.16), rot=(0, sx * 0.06, 0), mat=cloth_dark)
    add_beveled_box(f"Tack_Caparison_Trim_{sx}", (mid_x + sx * 0.30, saddle_y + 0.12, seat_z - 0.45), (0.030, 0.94, 0.045), rot=(0, sx * 0.04, 0), mat=oxblood_trim)

# 4. Bridle & reins reaching from pommel toward horse head
head_y = mn.y + body_len * 0.10
head_z = mn.z + body_h * 0.78
add_beveled_box("Tack_Headstall", (mid_x, head_y, head_z), (0.24, 0.30, 0.045), rot=(0.45, 0, 0), mat=leather_mat)
for sx in (-1, 1):
    p0 = Vector((mid_x + sx * 0.12, head_y - 0.06, head_z - 0.04))
    p1 = Vector((mid_x + sx * 0.18, saddle_y - 0.26, seat_z + 0.16))
    mid = (p0 + p1) * 0.5
    diff = p1 - p0
    add_beveled_box(f"Tack_Rein_{sx}", mid, (0.022, diff.length, 0.028), rot=(math.atan2(diff.z, diff.y), 0, 0), mat=leather_mat)

# Parent tack to armature root (or spine bone if found) so tack moves cleanly with the horse
if armatures:
    arm = armatures[0]
    spine = next((b for b in arm.pose.bones if any(k in b.name.lower() for k in ("spine", "torso", "chest", "body", "pelvis", "root"))), None)
    for o in tack_objs:
        o.parent = arm
        if spine and "Rein" not in o.name and "Headstall" not in o.name:
            o.parent_type = "BONE"
            o.parent_bone = spine.name
            o.matrix_parent_inverse = (arm.matrix_world @ spine.matrix).inverted()
        else:
            o.matrix_parent_inverse = arm.matrix_world.inverted()

# Exact rider mount anchor empty
seat_empty = bpy.data.objects.new("SaddleSeat", None)
seat_empty.location = (mid_x, saddle_y, seat_z + 0.06)
bpy.context.collection.objects.link(seat_empty)
if armatures:
    seat_empty.parent = armatures[0]
    seat_empty.matrix_parent_inverse = armatures[0].matrix_world.inverted()

# Export clean glTF 2.0 binary
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    export_apply=True,
    export_yup=True,
    export_animations=True,
    export_skins=True,
    export_lights=False,
    export_cameras=False,
)
print(f"[build_delmont_horse_141] exported {OUT_GLB} (size={os.path.getsize(OUT_GLB)} bytes, height={body_h:.2f}m)")
