# Vertical slice round 4 (lane #27d): a real walk for the System G6 crowd bodies (CC0). The Universal Animation Library
# (Quaternius, CC0; lane #29's vendored medieval subset) Walk_Loop is retargeted onto each G6 crowd GLB (lane #27b's
# derivatives: shared 43-bone skeleton, male and female) with lane #28's method (retarget_ual.py): world-space rotation
# deltas per mapped bone, a per-bone rest-direction correction (UAL T-pose vs G6 A-pose), the pelvis bob scaled by hip
# height. The clip is IN PLACE (the page moves the figure along the road; horizontal root motion is dropped). Bones the
# UAL map does not reach (fingers, toes, heels, weapon sockets) are keyed at rest so the walk defines the whole pose.
# The existing clips, meshes, atlas and io_slot extras are untouched; inputs are never modified; outputs go to a new folder.
# Also measures the clip's natural ground speed (stance-foot speed relative to the pelvis) in body heights per second.
#   blender -b --factory-startup --python-exit-code 1 -P scripts/slice/g6-walk.py -- <inDir> <ual.glb> <outDir> name.glb...
# A name may be an absolute path to lane #28's full g6_human_<sex>.glb: that becomes g6_<sex>_loadout.glb, the heavy
# guard outfit with TWO right-hand weapons (A: wep_main_hand_sword_old, B: wep_two_handed_sword), the helmet and the
# shield on their io_slot sockets, the 1024 PNG atlas (as scripts/slice/g6-crowd.py) and the idle/run clips, for the
# equipment-swap preview (Rowan's request). Other outfits and clips are dropped.
import bpy, sys, os, json, math
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:]
src, ualp, out, names = argv[0], argv[1], argv[2], argv[3:]
os.makedirs(out, exist_ok=True)
CLIP = 'Walk_Loop'
U2G = {'pelvis': 'pelvis', 'spine_03': 'torso', 'Head': 'head'}
for u, s in (('l', 'L'), ('r', 'R')):
    U2G.update({'clavicle_' + u: 'shoulder_' + s, 'upperarm_' + u: 'arm_upper_' + s, 'lowerarm_' + u: 'arm_lower_' + s,
                'hand_' + u: 'palm_' + s, 'thigh_' + u: 'leg_upper_' + s, 'calf_' + u: 'leg_lower_' + s, 'foot_' + u: 'foot_' + s})

# Round 5 (#27d, Rowan: "no crouched, bent-knee walk"): the retargeted UAL walk leaned the G6 torso 14-17 degrees
# forward (G6 idle -2, run 7) and dropped the pelvis up to 5% of hip height, which read as a crouch. The torso chain
# (pelvis, torso) is turned upright about the body's lateral axis so the mean pelvis-to-head lean over the cycle is
# LEAN_DEG forward (a natural walking lean), and the pelvis bob is scaled by BOB. Legs, arms and head keep their own
# world rotations from the source (they are keyed in world space), so the stride itself is unchanged.
UPRIGHT_BONES = ('pelvis', 'torso')
LEAN_DEG, BOB = 4.0, 0.6


def lean(arm, act, fr, fwd):
    sc = bpy.context.scene
    set_action(arm, act)
    acc, n = Vector((0, 0, 0)), 0
    for f in range(fr[0], fr[1] + 1):
        sc.frame_set(f)
        acc += (wh_pose(arm, 'head') - wh_pose(arm, 'pelvis')).normalized(); n += 1
    d = (acc / n).normalized()
    return d, math.degrees(math.atan2(d.dot(fwd), d.z))


def wh_pose(arm, b):
    return arm.matrix_world @ arm.pose.bones[b].head


def import_glb(path):
    before, acts = set(bpy.data.objects), set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=path)
    objs = [o for o in bpy.data.objects if o not in before]
    return [o for o in objs if o.type == 'ARMATURE'][0], objs, [a for a in bpy.data.actions if a not in acts]


def set_action(arm, act):
    arm.animation_data_create()
    arm.animation_data.action = act
    if act is None:
        return
    try:
        slots = list(act.slots)
        if slots:
            arm.animation_data.action_slot = slots[0]
    except Exception:
        pass


def wh(arm, b):
    return arm.matrix_world @ arm.data.bones[b].head_local


def bone_dir(arm, b):
    bb = arm.data.bones[b]
    return ((arm.matrix_world @ bb.tail_local) - (arm.matrix_world @ bb.head_local)).normalized()


def depth(b):
    return 0 if b.parent is None else 1 + depth(b.parent)


def retarget(srcA, dst, act, name, upright=None, bob=1.0):
    sc = bpy.context.scene
    set_action(srcA, act)
    set_action(dst, None)
    for pb in dst.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
        pb.rotation_mode = 'QUATERNION'
        for c in pb.constraints:
            c.mute = True
    new = bpy.data.actions.new(name)
    set_action(dst, new)
    sw, dw = srcA.matrix_world, dst.matrix_world
    scale = wh(dst, 'pelvis').z / wh(srcA, 'pelvis').z
    names = sorted([d for s_, d in U2G.items() if s_ in srcA.pose.bones and d in dst.pose.bones], key=lambda n: depth(dst.data.bones[n]))
    inv = {v: k for k, v in U2G.items()}
    corr = {d: bone_dir(dst, d).rotation_difference(bone_dir(srcA, inv[d])) for d in names}
    rest = [pb.name for pb in dst.pose.bones if pb.name not in names]
    f0, f1 = [int(round(x)) for x in act.frame_range]
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        for dn in names:
            sn = inv[dn]
            Ms = sw @ srcA.pose.bones[sn].matrix
            Rs = sw @ srcA.data.bones[sn].matrix_local
            delta = Ms.to_quaternion() @ Rs.to_quaternion().inverted()
            Rd = dw @ dst.data.bones[dn].matrix_local
            rot = delta @ corr[dn] @ Rd.to_quaternion()
            if upright is not None and dn in UPRIGHT_BONES:
                rot = upright @ rot
            dpb = dst.pose.bones[dn]
            if dn == 'pelvis':  # in place: only the vertical bob, scaled by hip height
                loc = Rd.translation + Vector((0, 0, (Ms.translation.z - Rs.translation.z) * scale * bob))
            else:
                loc = (dw @ dpb.matrix).translation
            dpb.matrix = dw.inverted() @ Matrix.LocRotScale(loc, rot, Vector((1, 1, 1)))
            bpy.context.view_layer.update()
        for dn in names:
            dpb = dst.pose.bones[dn]
            dpb.keyframe_insert('rotation_quaternion', frame=f)
            if dn == 'pelvis':
                dpb.keyframe_insert('location', frame=f)
    for rn in rest:
        pb = dst.pose.bones[rn]
        pb.matrix_basis = Matrix.Identity(4)
        for f in (f0, f1):
            pb.keyframe_insert('rotation_quaternion', frame=f)
            pb.keyframe_insert('location', frame=f)
    return new, (f0, f1), len(names), len(rest)


def natural_speed(arm, act, fr):
    # stance-foot speed relative to the pelvis, forward axis = the larger horizontal extent of foot travel
    sc = bpy.context.scene
    set_action(arm, act)
    fps = sc.render.fps / sc.render.fps_base
    height = (wh(arm, 'Head').z - min(wh(arm, 'foot_l').z, wh(arm, 'foot_r').z)) * 1.08
    speeds = []
    for foot in ('foot_l', 'foot_r'):
        pts = []
        for f in range(fr[0], fr[1] + 1):
            sc.frame_set(f)
            m = arm.matrix_world
            p, q = m @ arm.pose.bones[foot].head, m @ arm.pose.bones['pelvis'].head
            pts.append((p.x - q.x, p.y - q.y, p.z))
        zmin = min(p[2] for p in pts)
        ax = 0 if (max(p[0] for p in pts) - min(p[0] for p in pts)) > (max(p[1] for p in pts) - min(p[1] for p in pts)) else 1
        for a, b in zip(pts, pts[1:]):
            if a[2] < zmin + .02 * height and b[2] < zmin + .02 * height:
                speeds.append(abs(b[ax] - a[ax]) * fps)
    v = sorted(speeds)[len(speeds) // 2] if speeds else 0
    return {'fps': fps, 'frames': fr, 'seconds': (fr[1] - fr[0]) / fps, 'sourceHeight': round(height, 3), 'speed': round(v, 3),
            'heightsPerSecond': round(v / height, 4) if height else 0, 'stanceSamples': len(speeds)}


LOADOUT = {'male': ['human_male_head_default', 'human_male_heavy_armor', 'human_male_heavy_boots', 'human_male_heavy_gloves', 'human_male_heavy_helmet',
                    'wep_shield_old', 'wep_main_hand_sword_old', 'wep_two_handed_sword'],
           'female': ['human_female_head_default', 'human_female_heavy_armor', 'human_female_heavy_boots', 'human_female_heavy_gloves', 'human_female_heavy_helmet',
                      'wep_shield_old', 'wep_main_hand_sword_old', 'wep_two_handed_sword']}
KEEP = ('_idle', '_run', '_idle_combat_main_hand_melee', '_idle_combat_two_handed_melee')  # round 5: the authored grips


def prune_loadout(sex, garm, gobjs, gacts, tmp):
    keep = set(LOADOUT[sex])
    for o in list(gobjs):
        if o.type == 'MESH' and o.name not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    for a in list(gacts):
        if not a.name.endswith(KEEP):
            bpy.data.actions.remove(a)
    os.makedirs(tmp, exist_ok=True)
    for img in list(bpy.data.images):
        if img.size[0] == 0 or not img.users: continue
        if max(img.size) > 1024: img.scale(1024, 1024)
        p = os.path.join(tmp, 'loadout_' + sex + '_' + img.name.replace('/', '_') + '.png')
        img.filepath_raw = p; img.file_format = 'PNG'; img.save()
        if img.packed_file: img.unpack(method='REMOVE')
        img.filepath = p; img.source = 'FILE'; img.reload(); img.pack()
    return sorted(o.name for o in bpy.data.objects if o.type == 'MESH')


report = {'clip': CLIP, 'source': os.path.basename(ualp), 'files': {}}
for name in names:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    loadout = os.path.basename(name).startswith('g6_human_')
    garm, gobjs, gacts = import_glb(os.path.join(src, name))
    sex = 'female' if 'female' in os.path.basename(name) else 'male'
    kept = prune_loadout(sex, garm, gobjs, gacts, os.path.join(out, 'tmp')) if loadout else None
    name = ('g6_%s_loadout.glb' % sex) if loadout else name
    uarm, uobjs, uacts = import_glb(ualp)
    walk = [a for a in uacts if a.name == CLIP or a.name.startswith(CLIP)][0]
    if 'speed' not in report:
        report['speed'] = natural_speed(uarm, walk, [int(round(x)) for x in walk.frame_range])
    # facing: G6 and UAL both face -Y after import (checked by lane #28); align if not
    gf = math.copysign(1, (wh(garm, 'toes_L') - wh(garm, 'foot_L')).y)
    uf = math.copysign(1, (wh(uarm, 'ball_l') - wh(uarm, 'foot_l')).y)
    if gf != uf:
        uarm.rotation_mode = 'XYZ'; uarm.rotation_euler.z += math.pi; bpy.context.view_layer.update()
    act, fr, mapped, rested = retarget(uarm, garm, walk, 'human_%s_walk' % sex, bob=BOB)
    fwd = (wh(garm, 'toes_L') - wh(garm, 'foot_L')); fwd.z = 0; fwd.normalize()
    d0, lean0 = lean(garm, act, fr, fwd)
    target = (Vector((0, 0, 1)) * math.cos(math.radians(LEAN_DEG)) + fwd * math.sin(math.radians(LEAN_DEG))).normalized()
    side = fwd.cross(Vector((0, 0, 1))).normalized()
    d0p = (d0 - side * d0.dot(side)).normalized()  # sagittal component only: no sideways tilt is introduced
    upright = d0p.rotation_difference(target)
    bpy.data.actions.remove(act)
    act, fr, mapped, rested = retarget(uarm, garm, walk, 'human_%s_walk' % sex, upright=upright, bob=BOB)
    _, lean1 = lean(garm, act, fr, fwd)
    for o in uobjs:
        bpy.data.objects.remove(o, do_unlink=True)
    for a in uacts:
        bpy.data.actions.remove(a)
    set_action(garm, None)
    bpy.ops.export_scene.gltf(filepath=os.path.join(out, name), export_format='GLB', export_image_format='AUTO', export_extras=True,
                              export_animations=True, export_animation_mode='ACTIONS', export_skins=True, export_yup=True)
    report['files'][name] = {'actions': [a.name for a in bpy.data.actions], 'frames': fr, 'mappedBones': mapped, 'restBones': rested, 'facingFlip': gf != uf, 'leanDeg': {'before': round(lean0, 2), 'after': round(lean1, 2), 'target': LEAN_DEG}, 'bob': BOB, **({'loadoutMeshes': kept} if kept else {})}
    print('G6WALK', name, json.dumps(report['files'][name]))
json.dump(report, open(os.path.join(out, 'walk-report.json'), 'w'), indent=1)
print('G6WALK_DONE', json.dumps(report.get('speed')))
