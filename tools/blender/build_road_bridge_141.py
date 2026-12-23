# Headless Blender 5.3.1 build script: Stone Royal Highway Bridge (delmont_royal_bridge.glb)
# Builds a beveled stone-paved arched Gothic river bridge with cutwater piers, stone parapets,
# raised royal-highway curb stones, and wrought-iron bridge lantern posts.
#
# Run:
#   blender -b --factory-startup --python tools/blender/build_road_bridge_141.py -- <out.glb>
import sys
import os
import math
import bpy

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
if len(args) < 1:
    raise SystemExit("Usage: blender -b --python build_road_bridge_141.py -- <out.glb>")
OUT_GLB = os.path.abspath(args[0])
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)

def pbr(name, color, roughness=0.78, metallic=0.0, emission=None, em_strength=0.0):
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

stone = pbr("BridgeAshlar", (0.31, 0.32, 0.34), roughness=0.82)
stone_dark = pbr("BridgeWetStone", (0.19, 0.21, 0.23), roughness=0.52)
cobble = pbr("RoyalHighwayCobble", (0.36, 0.35, 0.33), roughness=0.72)
iron = pbr("BridgeIron", (0.16, 0.18, 0.21), roughness=0.38, metallic=0.88)
lantern_glow = pbr("BridgeLanternGlow", (1.0, 0.68, 0.26), roughness=0.2, emission=(1.0, 0.62, 0.22), em_strength=7.0)

def box(name, loc, scale, mat, rot=(0, 0, 0), bevel=0.02):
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

# Bridge spans Y in [-7.5, 7.5] (15m long), deck width 7.4m (wide royal highway!)
# Deck rises gracefully at centre (+0.55m camber) over river channel
segs = 10
for i in range(segs):
    t = -0.5 + (i + 0.5) / segs
    y = t * 15.0
    camber = math.cos(t * math.pi) * 0.55
    slope = -math.sin(t * math.pi) * math.pi * 0.55 / 15.0
    box(f"Deck_{i}", (0, y, camber - 0.15), (7.0, 1.56, 0.34), cobble, rot=(slope, 0, 0), bevel=0.03)
    for sx in (-1, 1):
        # Raised stone curb & masonry parapet wall
        box(f"Curb_{sx}_{i}", (sx * 3.45, y, camber + 0.12), (0.48, 1.56, 0.24), stone, rot=(slope, 0, 0), bevel=0.03)
        box(f"Parapet_{sx}_{i}", (sx * 3.68, y, camber + 0.58), (0.42, 1.54, 0.88), stone, rot=(slope, 0, 0), bevel=0.035)
        box(f"Coping_{sx}_{i}", (sx * 3.68, y, camber + 1.05), (0.54, 1.58, 0.12), stone_dark, rot=(slope, 0, 0), bevel=0.025)

# Massive cutwater piers anchoring into riverbed
for py in (-4.8, 4.8):
    box(f"Pier_{py}", (0, py, -1.2), (8.2, 1.75, 2.5), stone_dark, bevel=0.06)
    for sx in (-1, 1):
        box(f"Cutwater_{sx}_{py}", (sx * 4.25, py, -1.25), (1.1, 1.1, 2.4), stone_dark, rot=(0, 0, math.pi * 0.25), bevel=0.05)

# Four entrance bollards & iron lantern posts
for py in (-7.2, 7.2):
    for sx in (-1, 1):
        box(f"Post_{sx}_{py}", (sx * 3.72, py, 1.0), (0.66, 0.66, 2.0), stone, bevel=0.04)
        box(f"LanternStem_{sx}_{py}", (sx * 3.72, py, 2.38), (0.07, 0.07, 0.78), iron, bevel=0.008)
        box(f"LanternGlass_{sx}_{py}", (sx * 3.72, py, 2.86), (0.28, 0.28, 0.34), lantern_glow, bevel=0.015)
        box(f"LanternCap_{sx}_{py}", (sx * 3.72, py, 3.08), (0.42, 0.42, 0.10), iron, bevel=0.015)

bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    export_apply=True,
    export_yup=True,
    export_lights=False,
    export_cameras=False,
)
print(f"[build_road_bridge_141] exported {OUT_GLB} (size={os.path.getsize(OUT_GLB)} bytes)")
