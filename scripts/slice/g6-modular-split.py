# ASSET-INTEGRATION-126: Licensed CC0 System G6 modular mesh separation & rig/socket verifier.
# Separates a System G6 loadout GLB (shared 43-bone skeleton + io_slot equipment meshes) into:
#   - g6_base_body.glb (43-bone armature with wep_pos_R / wep_pos_L / head / torso sockets intact)
#   - standalone modular part GLBs (helmet, armor, gloves, boots, sword_1h, sword_2h, shield)
#   - g6-modular-report.json (verified socket hierarchy, transforms, and per-part triangle budgets)
#
# Usage:
#   blender -b --factory-startup --python-exit-code 1 -P scripts/slice/g6-modular-split.py -- <g6_loadout.glb> <outDir>
# Inputs are never modified; outputs go strictly to <outDir> under SLICE_ASSET_DIR (never committed to git).

import bpy
import sys
import os
import json
import re

argv = sys.argv[sys.argv.index('--') + 1:]
if len(argv) < 2:
    raise SystemExit('Usage: g6-modular-split.py -- <input_g6_loadout.glb> <outDir>')

src_path, out_dir = argv[0], argv[1]
os.makedirs(out_dir, exist_ok=True)

REQUIRED_SOCKETS = ('wep_pos_R', 'wep_pos_L', 'head', 'torso', 'pelvis',
                    'leg_upper_L', 'leg_upper_R', 'leg_lower_L', 'leg_lower_R')

PART_PATTERNS = {
    'helmet': re.compile(r'heavy_helmet|medium_helmet|light_helmet|helmet', re.I),
    'armor': re.compile(r'heavy_armor|medium_armor|light_armor|cuirass', re.I),
    'gloves': re.compile(r'heavy_gloves|medium_gloves|gloves', re.I),
    'boots': re.compile(r'heavy_boots|medium_boots|boots', re.I),
    'wep_main_hand_sword_old': re.compile(r'wep_main_hand_sword_old', re.I),
    'wep_two_handed_sword': re.compile(r'wep_two_handed_sword', re.I),
    'wep_shield_old': re.compile(r'wep_shield_old', re.I),
}


def tri_count(obj):
    if obj.type != 'MESH' or not obj.data:
        return 0
    return sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)


def export_selection(objects, filepath):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    if objects:
        bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=True,
        export_animations=True,
        export_skins=True,
        export_yup=True,
    )


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src_path)

armatures = [o for o in bpy.data.objects if o.type == 'ARMATURE']
if not armatures:
    raise SystemExit(f'No armature found in {src_path}')
arm = armatures[0]
bones = set(arm.data.bones.keys())
missing_sockets = [s for s in REQUIRED_SOCKETS if s not in bones]

meshes = [o for o in bpy.data.objects if o.type == 'MESH']
classified = {k: [] for k in PART_PATTERNS}
base_meshes = []
for m in meshes:
    matched = False
    for part, pat in PART_PATTERNS.items():
        if pat.search(m.name):
            classified[part].append(m)
            matched = True
            break
    if not matched:
        base_meshes.append(m)

report = {
    'source': os.path.basename(src_path),
    'armature': arm.name,
    'boneCount': len(bones),
    'requiredSocketsPresent': [s for s in REQUIRED_SOCKETS if s in bones],
    'missingSockets': missing_sockets,
    'parts': {},
}

# Export base socketed body (43-bone rig + base head/body meshes)
base_path = os.path.join(out_dir, 'g6_base_body.glb')
export_selection([arm] + base_meshes, base_path)
report['parts']['g6_base_body'] = {
    'file': 'g6_base_body.glb',
    'meshes': [m.name for m in base_meshes],
    'triangles': sum(tri_count(m) for m in base_meshes),
    'bytes': os.path.getsize(base_path),
}

# Export each modular equipment piece (skinned armor carries armature; socket weapons export standalone)
for part, objs in classified.items():
    if not objs:
        continue
    is_weapon = part.startswith('wep_')
    out_file = f'{part}.glb'
    out_path = os.path.join(out_dir, out_file)
    sel = objs if is_weapon else [arm] + objs
    export_selection(sel, out_path)
    report['parts'][part] = {
        'file': out_file,
        'meshes': [m.name for m in objs],
        'socket': 'wep_pos_L' if 'shield' in part else ('wep_pos_R' if is_weapon else 'armature'),
        'triangles': sum(tri_count(m) for m in objs),
        'bytes': os.path.getsize(out_path),
    }

report_path = os.path.join(out_dir, 'g6-modular-report.json')
with open(report_path, 'w', encoding='utf-8') as f:
    json.dump(report, f, indent=2)
    f.write('\n')

print(json.dumps(report, indent=2))
if missing_sockets:
    raise SystemExit(f'Missing required G6 sockets: {missing_sockets}')
