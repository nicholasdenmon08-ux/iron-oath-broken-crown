# Headless Blender 5.3.1 builder: Round 146 aggressive distant LODs & optimized iron lantern
# Produces lightweight CC0 derivatives inside ~/Movies/Merlin Studios/Inbox/benchmark-delmont-141/
# without modifying source assets in library-127/ or optimized/delmont52/.
import os
import sys
import bpy

argv = sys.argv
args = argv[argv.index("--") + 1:] if "--" in argv else []
if len(args) < 2:
    raise SystemExit("Usage: blender -b --python build_round146_lods.py -- <inbox_root> <out_dir>")
INBOX, OUT_DIR = os.path.abspath(args[0]), os.path.abspath(args[1])
os.makedirs(OUT_DIR, exist_ok=True)

JOBS = [
    ("library-127/polyhaven-lod/fir_sapling_lod_phone.glb", "fir_sapling_lod1.glb", 2600),
    ("library-127/polyhaven-lod/shrub_01_lod_phone.glb", "shrub_01_lod1.glb", 2000),
    ("library-127/polyhaven-lod/boulder_01_lod_phone.glb", "boulder_01_lod1.glb", 1600),
    ("optimized/delmont52/ph_Lantern_01_1k.glb", "lantern_iron_lod.glb", 2600),
]

for rel_in, out_name, target_tris in JOBS:
    src = os.path.join(INBOX, rel_in)
    dst = os.path.join(OUT_DIR, out_name)
    if not os.path.exists(src):
        print(f"[round146_lods] SKIP missing {src}")
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    total_before = sum(sum(max(1, len(p.vertices) - 2) for p in o.data.polygons) for o in meshes)
    if total_before > target_tris:
        ratio = max(0.04, min(0.95, target_tris / total_before))
        for o in meshes:
            tris = sum(max(1, len(p.vertices) - 2) for p in o.data.polygons)
            if tris < 60:
                continue
            mod = o.modifiers.new("LODDecimate", "DECIMATE")
            mod.ratio = max(0.04, min(0.98, ratio))
            bpy.context.view_layer.objects.active = o
            try:
                bpy.ops.object.modifier_apply(modifier=mod.name)
            except Exception as e:
                print(f"[round146_lods] warn decimate {o.name}: {e}")
    total_after = sum(sum(max(1, len(p.vertices) - 2) for p in o.data.polygons) for o in meshes)
    bpy.ops.export_scene.gltf(
        filepath=dst,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_lights=False,
        export_cameras=False,
    )
    print(f"[round146_lods] {out_name}: {total_before} -> {total_after} tris ({os.path.getsize(dst)//1024} KB)")
