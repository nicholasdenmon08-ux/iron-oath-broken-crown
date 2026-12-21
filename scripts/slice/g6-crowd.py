# Vertical slice round 2 (lane #27b): crowd-tier derivatives of lane #28's System G6 presets (CC0) that the model gate
# can verify: the WebP atlas becomes one 1024 px PNG (the gate reads PNG / JPEG / KTX2 headers only), and only the
# clips the slice plays are kept (idle, run, pray, gathering). Skeleton, meshes, io_slot extras untouched.
# The inputs are never modified; outputs go to a new folder.
#   blender -b --factory-startup --python-exit-code 1 -P scripts/slice/g6-crowd.py -- <inDir> <outDir> <tmpDir> name.glb...
import bpy, sys, os
argv = sys.argv[sys.argv.index('--') + 1:]
src, out, tmp, names = argv[0], argv[1], argv[2], argv[3:]
os.makedirs(out, exist_ok=True); os.makedirs(tmp, exist_ok=True)
KEEP = ('_idle', '_run', '_pray', '_gathering')
for name in names:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(src, name))
    for a in list(bpy.data.actions):
        if not a.name.endswith(KEEP):
            bpy.data.actions.remove(a)
    kept = [a.name for a in bpy.data.actions]
    for img in list(bpy.data.images):
        if img.size[0] == 0: continue
        if max(img.size) > 1024: img.scale(1024, 1024)
        p = os.path.join(tmp, os.path.splitext(name)[0] + '_' + img.name.replace('/', '_') + '.png')
        img.filepath_raw = p; img.file_format = 'PNG'; img.save()
        img.unpack(method='REMOVE') if img.packed_file else None
        img.filepath = p; img.source = 'FILE'; img.reload(); img.pack()
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, name), export_format='GLB', export_image_format='AUTO', export_extras=True,
                              export_animations=True, export_animation_mode='ACTIONS', export_skins=True, export_yup=True)
    print('G6CROWD', name, 'clips', kept)
