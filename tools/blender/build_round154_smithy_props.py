# Headless Blender 5.3.1: ROUND 154 smithy props. Converts CC0 Quaternius "Fantasy Props MegaKit [Standard]" glTFs
# (library-127 pack, read-only source; licence file License_Standard.txt = CC0 1.0) into single-file GLBs for the private dev slice.
#   blender -b --python build_round154_smithy_props.py -- <Fantasy_Props_MegaKit_Standard_/Exports/glTF> <out_dir>
import os, sys, bpy

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if len(args) < 2:
    raise SystemExit("Usage: blender -b --python build_round154_smithy_props.py -- <glTF dir> <out dir>")
SRC, OUT = os.path.abspath(args[0]), os.path.abspath(args[1])
os.makedirs(OUT, exist_ok=True)
NAMES = ["Anvil", "WeaponStand", "Sword_Bronze", "Axe_Bronze", "Shield_Wooden", "Workbench", "Bucket_Metal",
         "Barrel", "Torch_Metal", "Pickaxe_Bronze", "Chest_Wood", "Crate_Wooden", "Workbench_Drawers"]
for n in NAMES:
    src = os.path.join(SRC, n + ".gltf")
    if not os.path.exists(src):
        print("[round154] SKIP missing", src); continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)
    tris = sum(sum(max(1, len(p.vertices) - 2) for p in o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    for img in bpy.data.images:   # the kit ships 2k-4k atlases; the slice only needs 1k (mobile texture memory)
        if img.size[0] > 1024 or img.size[1] > 1024:
            img.scale(1024, 1024)
    dst = os.path.join(OUT, "mk_" + n.lower() + ".glb")
    bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB", use_selection=False, export_apply=True, export_image_format="JPEG", export_jpeg_quality=85)
    print(f"[round154] {n}: {tris} tris -> {dst} ({os.path.getsize(dst)} bytes)")
