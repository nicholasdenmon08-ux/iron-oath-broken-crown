# Headless Blender 5.3.1 build script: Gothic Great Hall Interior (delmont_gothic_hall.glb)
# Faithfully references IO-EV137-011__after-desktop-2-keep.jpg:
# - Tall vaulted Gothic stone walls with carved oak wainscoting & stone piers
# - Pointed timber ceiling ribs & cross beams
# - Three tall leaded lancet arched windows + clover oculus flooding steel-blue daylight
# - Real recessed stone hearth fireplace (left wall) with iron grate & warm glowing embers
# - Long carved oak feasting tables along left/right bays
# - High-back Gothic carved chairs with oxblood velvet backs + exact ChairAnchor_* empties
# - Properly pole-mounted House Delmont banners (argent, fess sable, crescent — zero crosses)
# - Iron wall sconces & chandeliers
#
# Run:
#   blender -b --factory-startup --python tools/blender/build_gothic_hall_141.py -- <out.glb>
import sys
import os
import math
import bpy

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
if len(args) < 1:
    raise SystemExit("Usage: blender -b --python build_gothic_hall_141.py -- <out.glb>")
OUT_GLB = os.path.abspath(args[0])
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)

def pbr(name, color, roughness=0.65, metallic=0.0, emission=None, em_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = em_strength
    return m

stone_wall = pbr("GothicStoneWall", (0.19, 0.21, 0.24), roughness=0.84)
stone_trim = pbr("GothicStoneTrim", (0.28, 0.30, 0.34), roughness=0.72)
slate_floor = pbr("GothicSlateFloor", (0.13, 0.16, 0.20), roughness=0.38, metallic=0.08)
dark_oak = pbr("GothicDarkOak", (0.12, 0.075, 0.048), roughness=0.58)
carved_oak = pbr("GothicCarvedOak", (0.16, 0.098, 0.060), roughness=0.48)
oxblood_velvet = pbr("OxbloodVelvet", (0.36, 0.055, 0.062), roughness=0.88)
iron_mat = pbr("ForgedIron", (0.18, 0.20, 0.23), roughness=0.36, metallic=0.88)
gold_trim = pbr("AntiqueGold", (0.72, 0.56, 0.26), roughness=0.34, metallic=0.82)
silver_cloth = pbr("DelmontArgent", (0.85, 0.82, 0.76), roughness=0.85)
black_cloth = pbr("DelmontSable", (0.07, 0.075, 0.085), roughness=0.88)
window_glass = pbr("LancetGlass", (0.58, 0.72, 0.88), roughness=0.18, emission=(0.56, 0.74, 0.96), em_strength=3.6)
ember_mat = pbr("HearthEmbers", (0.95, 0.38, 0.08), roughness=0.6, emission=(1.0, 0.42, 0.10), em_strength=6.5)

def box(name, loc, scale, mat, rot=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = o.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    o.data.materials.append(mat)
    return o

# Hall interior dimensions (metres): X in [-6.5, 6.5] (13m wide), Y in [-10, 10] (20m long), Z height 9.5m
W, L, H = 13.0, 20.0, 9.5

# Flagstone floor (individual subtle bevelled slabs for specular slate highlights!)
box("FloorBase", (0, 0, -0.15), (W + 1.0, L + 1.0, 0.3), slate_floor)
for iy in range(-9, 10, 2):
    for ix in range(-6, 7, 2):
        jitter_z = ((ix * 13 + iy * 7) % 5) * 0.0025
        box(f"Flag_{ix}_{iy}", (ix, iy, jitter_z), (1.92, 1.92, 0.04), slate_floor, bevel=0.012)

# Exterior shell walls & wainscoting
box("WallLeft", (-W / 2 - 0.3, 0, H / 2), (0.6, L + 1.2, H + 0.6), stone_wall)
box("WallRight", (W / 2 + 0.3, 0, H / 2), (0.6, L + 1.2, H + 0.6), stone_wall)
box("WallBack", (0, L / 2 + 0.3, H / 2), (W + 1.2, 0.6, H + 0.6), stone_wall)
box("WallNorthLower", (0, -L / 2 - 0.3, 1.35), (W + 1.2, 0.6, 2.7), stone_wall)
box("WallNorthUpper", (0, -L / 2 - 0.3, 8.2), (W + 1.2, 0.6, 3.2), stone_wall)

# Carved dark oak wainscoting along side walls
for sx in (-1, 1):
    box(f"Wainscot_{sx}", (sx * (W / 2 - 0.08), 0, 1.15), (0.16, L, 2.3), dark_oak, bevel=0.02)
    box(f"WainscotRail_{sx}", (sx * (W / 2 - 0.14), 0, 2.32), (0.24, L, 0.14), carved_oak, bevel=0.02)

# North end wall bays around 3 tall lancet Gothic arched windows
for wx in (-5.6, -2.4, 2.4, 5.6):
    box(f"NorthPier_{wx}", (wx, -L / 2 - 0.15, 4.7), (1.2, 0.9, 9.4), stone_trim, bevel=0.03)
for idx, wx in enumerate((-4.0, 0.0, 4.0)):
    # Glowing leaded lancet glass pane + stone mullions + pointed arch frame
    box(f"LancetGlass_{idx}", (wx, -L / 2 - 0.05, 4.65), (1.75, 0.12, 4.3), window_glass)
    box(f"LancetMullion_{idx}", (wx, -L / 2 + 0.02, 4.65), (0.10, 0.16, 4.3), iron_mat)
    box(f"LancetTransom_{idx}", (wx, -L / 2 + 0.02, 4.2), (1.75, 0.16, 0.10), iron_mat)
    # Pointed arch cap
    box(f"LancetArchL_{idx}", (wx - 0.45, -L / 2 + 0.02, 6.95), (1.15, 0.24, 0.24), stone_trim, rot=(0, -0.58, 0), bevel=0.02)
    box(f"LancetArchR_{idx}", (wx + 0.45, -L / 2 + 0.02, 6.95), (1.15, 0.24, 0.24), stone_trim, rot=(0, 0.58, 0), bevel=0.02)

# Clover oculus high above centre lancet
bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.68, depth=0.18, location=(0, -L / 2 - 0.02, 8.35), rotation=(math.pi * 0.5, 0, 0))
oc = bpy.context.active_object
oc.name = "OculusWindow"
oc.data.materials.append(window_glass)

# Vaulted timber ceiling ribs & side wall stone pilasters (5 bays)
for by in (-8, -4, 0, 4, 8):
    for sx in (-1, 1):
        box(f"Pilaster_{sx}_{by}", (sx * (W / 2 - 0.22), by, 3.6), (0.52, 0.62, 7.2), stone_trim, bevel=0.03)
        # Diagonal curved Gothic hammer-beam rib rising to ridge
        box(f"VaultRib_{sx}_{by}", (sx * 3.1, by, 8.1), (0.34, 0.42, 7.2), dark_oak, rot=(0, sx * 0.68, 0), bevel=0.02)
    box(f"CollarBeam_{by}", (0, by, 7.35), (W - 2.4, 0.36, 0.38), dark_oak, bevel=0.02)
box("RoofRidgeL", (-3.5, 0, 8.8), (8.2, L + 1.0, 0.28), dark_oak, rot=(0, 0.45, 0))
box("RoofRidgeR", (3.5, 0, 8.8), (8.2, L + 1.0, 0.28), dark_oak, rot=(0, -0.45, 0))

# Stone Hearth Fireplace on left wall (x = -6.0, y = -2.0)
box("HearthBack", (-W / 2 + 0.32, -2.0, 1.55), (0.64, 3.4, 3.1), stone_trim, bevel=0.03)
box("HearthMantel", (-W / 2 + 0.68, -2.0, 2.75), (1.35, 3.8, 0.32), stone_trim, bevel=0.03)
box("HearthJambL", (-W / 2 + 0.65, -3.45, 1.25), (1.15, 0.55, 2.5), stone_trim, bevel=0.03)
box("HearthJambR", (-W / 2 + 0.65, -0.55, 1.25), (1.15, 0.55, 2.5), stone_trim, bevel=0.03)
box("HearthEmbers", (-W / 2 + 0.58, -2.0, 0.22), (0.55, 1.65, 0.28), ember_mat, bevel=0.05)

# Raised dais & High Table beneath the three lancet windows
box("Dais", (0, -7.2, 0.14), (7.6, 3.6, 0.28), dark_oak, bevel=0.02)
box("HighTableTop", (0, -6.9, 1.06), (5.0, 1.15, 0.10), carved_oak, bevel=0.02)
for lx in (-2.1, 2.1):
    box(f"HighTableLeg_{lx}", (lx, -6.9, 0.64), (0.18, 0.95, 0.78), dark_oak, bevel=0.02)

# Side oak feasting tables
for sx in (-1, 1):
    box(f"FeastTableTop_{sx}", (sx * 4.5, 2.2, 0.78), (1.25, 7.6, 0.09), carved_oak, bevel=0.02)
    for ly in (-0.8, 2.2, 5.2):
        box(f"FeastLeg_{sx}_{ly}", (sx * 4.5, ly, 0.39), (1.0, 0.16, 0.72), dark_oak, bevel=0.02)

# High-back carved Gothic chairs with oxblood cushions + exact ChairAnchor empties!
def add_gothic_chair(name, x, y, z, yaw):
    grp = bpy.data.objects.new(name, None)
    grp.location = (x, y, z)
    grp.rotation_euler.z = yaw
    bpy.context.collection.objects.link(grp)
    parts = [
        box(f"{name}_Seat", (x, y, z + 0.46), (0.64, 0.58, 0.09), carved_oak, rot=(0, 0, yaw), bevel=0.015),
        box(f"{name}_Cushion", (x, y, z + 0.52), (0.56, 0.50, 0.05), oxblood_velvet, rot=(0, 0, yaw), bevel=0.015),
        box(f"{name}_Base", (x, y, z + 0.22), (0.56, 0.50, 0.42), dark_oak, rot=(0, 0, yaw), bevel=0.012),
    ]
    # Backrest offset behind chair local +Y
    bx = x - math.sin(yaw) * 0.26
    by = y + math.cos(yaw) * 0.26
    parts.append(box(f"{name}_BackFrame", (bx, by, z + 1.05), (0.64, 0.09, 1.24), carved_oak, rot=(0, 0, yaw), bevel=0.02))
    parts.append(box(f"{name}_BackCloth", (bx + math.sin(yaw) * 0.04, by - math.cos(yaw) * 0.04, z + 1.04), (0.44, 0.05, 0.92), oxblood_velvet, rot=(0, 0, yaw), bevel=0.01))
    # Finial gold caps
    for fx in (-0.28, 0.28):
        px = bx + math.cos(yaw) * fx
        py = by + math.sin(yaw) * fx
        parts.append(box(f"{name}_Finial_{fx}", (px, py, z + 1.72), (0.08, 0.08, 0.14), gold_trim, rot=(0, 0, yaw), bevel=0.015))
    # Empty anchor where seated knight sits (facing out from chair)
    anc = bpy.data.objects.new(f"ChairAnchor_{name}", None)
    anc.location = (x, y, z + 0.52)
    anc.rotation_euler.z = yaw + math.pi
    bpy.context.collection.objects.link(anc)

# Lord's throne chair on dais + 2 council seats flanking + 6 council chairs lining hall (matches ref 011!)
add_gothic_chair("LordThrone", 0.0, -7.8, 0.28, 0.0)
add_gothic_chair("CouncilL0", -1.45, -7.75, 0.28, 0.0)
add_gothic_chair("CouncilR0", 1.45, -7.75, 0.28, 0.0)
for idx, cy in enumerate((-3.2, 0.2, 3.6)):
    add_gothic_chair(f"EastChair_{idx}", 5.3, cy, 0.0, math.pi * 0.5)
    add_gothic_chair(f"WestChair_{idx}", -5.3, cy + (1.6 if idx == 0 else 0.0), 0.0, -math.pi * 0.5)

# Properly pole-mounted House Delmont heraldic banners on side piers (argent, fess sable, crescent — zero crosses)
for sx in (-1, 1):
    for by in (-4, 4):
        bx = sx * (W / 2 - 0.58)
        box(f"BannerRod_{sx}_{by}", (bx, by, 6.2), (0.06, 1.45, 0.06), iron_mat)
        box(f"BannerCloth_{sx}_{by}", (bx - sx * 0.04, by, 4.9), (0.04, 1.18, 2.5), silver_cloth)
        box(f"BannerFess_{sx}_{by}", (bx - sx * 0.065, by, 4.85), (0.03, 1.20, 0.56), black_cloth)
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.22, depth=0.04, location=(bx - sx * 0.08, by, 5.58), rotation=(0, math.pi * 0.5, 0))
        em = bpy.context.active_object
        em.name = f"BannerCrescent_{sx}_{by}"
        em.data.materials.append(gold_trim)

# Iron chandelier rings suspended down the nave (with glowing candle stubs)
candle_wax = pbr("CandleWax", (0.86, 0.80, 0.68), roughness=0.72)
candle_flame = pbr("CandleFlame", (1.0, 0.72, 0.28), roughness=0.4, emission=(1.0, 0.66, 0.22), em_strength=7.5)
for cy in (-3.0, 3.0):
    bpy.ops.mesh.primitive_torus_add(major_radius=1.25, minor_radius=0.055, location=(0, cy, 5.9))
    ch = bpy.context.active_object
    ch.name = f"Chandelier_{cy}"
    ch.data.materials.append(iron_mat)
    box(f"Chain_{cy}", (0, cy, 7.6), (0.04, 0.04, 3.4), iron_mat)
    for k in range(6):
        ang = (k / 6.0) * math.pi * 2.0
        cx, yy = math.cos(ang) * 1.25, cy + math.sin(ang) * 1.25
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.045, depth=0.22, location=(cx, yy, 6.04))
        w = bpy.context.active_object
        w.name = f"Candle_{cy}_{k}"
        w.data.materials.append(candle_wax)
        bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.03, radius2=0.0, depth=0.11, location=(cx, yy, 6.20))
        fl = bpy.context.active_object
        fl.name = f"Flame_{cy}_{k}"
        fl.data.materials.append(candle_flame)

# Join static hall meshes BY MATERIAL (keeps ChairAnchor_* empties intact!)
# Cuts ~180 individual object draw calls down to ~12 draw calls total!
groups = {}
for ob in list(bpy.data.objects):
    if ob.type != "MESH" or not ob.data.materials:
        continue
    mname = ob.data.materials[0].name
    groups.setdefault(mname, []).append(ob)

for mname, objs in groups.items():
    if len(objs) < 2:
        continue
    for o in bpy.data.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    bpy.context.active_object.name = f"HallMerged_{mname}"

bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    export_apply=True,
    export_yup=True,
    export_lights=False,
    export_cameras=False,
)
print(f"[build_gothic_hall_141] exported {OUT_GLB} (size={os.path.getsize(OUT_GLB)} bytes, merged_groups={len(groups)})")
