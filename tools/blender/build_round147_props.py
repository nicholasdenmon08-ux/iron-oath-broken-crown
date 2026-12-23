# Headless Blender 5.3.1 builder: Round 147 Poly Haven CC0 table settings, forest fern & castle door
# Reads from ~/Movies/Merlin Studios/Inbox/library-127/polyhaven/ (read-only sources),
# exports lean decimated GLBs into ~/Movies/Merlin Studios/Inbox/benchmark-delmont-141/.
import os
import sys
import bpy

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
if len(args) < 2:
    raise SystemExit("Usage: blender -b --python build_round147_props.py -- <polyhaven_dir> <out_dir>")
PH_DIR, OUT_DIR = os.path.abspath(args[0]), os.path.abspath(args[1])
os.makedirs(OUT_DIR, exist_ok=True)

JOBS = [
    ("brass_goblets/brass_goblets_1k.gltf",           "ph_goblets_lod.glb",       2200),
    ("brass_candleholders/brass_candleholders_1k.gltf","ph_candleholder_lod.glb", 2600),
    ("metal_jug/metal_jug_1k.gltf",                   "ph_metal_jug_lod.glb",     1800),
    ("wooden_bowl_02/wooden_bowl_02_1k.gltf",         "ph_wooden_bowl_lod.glb",   1200),
    ("fern_02/fern_02_1k.gltf",                       "ph_fern_lod.glb",          1400),
    ("large_castle_door/large_castle_door_1k.gltf",   "ph_castle_door_lod.glb",   4500),
]

for rel_in, out_name, target_tris in JOBS:
    src = os.path.join(PH_DIR, rel_in)
    dst = os.path.join(OUT_DIR, out_name)
    if not os.path.exists(src):
        print(f"[round147_props] SKIP missing {src}")
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    total_before = sum(sum(max(1, len(p.vertices) - 2) for p in o.data.polygons) for o in meshes)
    if total_before > target_tris:
        ratio = max(0.05, min(0.95, target_tris / total_before))
        for o in meshes:
            tris = sum(max(1, len(p.vertices) - 2) for p in o.data.polygons)
            if tris < 60:
                continue
            mod = o.modifiers.new("LODDecimate", "DECIMATE")
            mod.ratio = max(0.05, min(0.98, ratio))
            bpy.context.view_layer.objects.active = o
            try:
                bpy.ops.object.modifier_apply(modifier=mod.name)
            except Exception as e:
                print(f"[round147_props] warn {o.name}: {e}")
    total_after = sum(sum(max(1, len(p.vertices) - 2) for p in o.data.polygons) for o in meshes)
    bpy.ops.export_scene.gltf(
        filepath=dst,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_lights=False,
        export_cameras=False,
    )
    print(f"[round147_props] {out_name}: {total_before} -> {total_after} tris ({os.path.getsize(dst)//1024} KB)")
