// Vertical slice round 5 (lane #27d): fit and verify the G6 equipment grips. DEV ONLY, PROVISIONAL.
//   node scripts/slice/grip-fit.mjs <g6_<sex>_loadout.glb> [--json]
// System G6's sockets (wep_pos_R / wep_pos_L on the palms) are authored for its combat idles: in the relaxed idle
// and the retargeted walk the same socket points the sword straight ahead like a lance and lays the shield flat like
// a plank. This derives a RELAXED socket rotation per item (the item turns about its own grip point, so the hand
// still holds it: no drift):
//   shield: the exact world orientation G6 authored for its shield in human_<sex>_idle_combat_main_hand_melee (upright,
//           face outward), carried on the hanging arm;
//   one-handed sword: blade down beside the leg, edge forward, flat to the side.
// It then CHECKS each item against the skinned body (every armour/boot/glove/head/helmet vertex, posed on the CPU)
// over the relaxed idle and every walk frame, and the two-handed sword against its authored two-hand stance (both
// palms on the hilt). Prints the quaternions slice-core.js GRIP must carry, and the clearance numbers.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), T = path.join(here, '../../node_modules/three/');
const THREE = await import(T + 'build/three.module.js');
const {GLTFLoader} = await import(T + 'examples/jsm/loaders/GLTFLoader.js');
// geometry only: images are not decoded
globalThis.self = globalThis; globalThis.createImageBitmap = async () => ({width: 1, height: 1, close() {}});
THREE.ImageBitmapLoader.prototype.load = function (u, ok) { setTimeout(() => ok({width: 1, height: 1, close() {}}), 0); };
THREE.ImageLoader.prototype.load = function (u, ok) { const i = {width: 1, height: 1}; setTimeout(() => ok(i), 0); return i; };
URL.createObjectURL = () => 'blob:x';

export const RELAXED_SWORD_BLADE = [-.12, -.96, .25];
// the shield's foot splayed outward (about the body's forward axis) so the swinging leg clears it in the walk
export const SHIELD_SPLAY_DEG = +(process.env.SHIELD_SPLAY ?? 10); // down, a little forward and outward (figure faces +z, right is -x)

export async function fit(file) {
  const b = fs.readFileSync(file), ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  const g = await new Promise((r, j) => new GLTFLoader().parse(ab, '', r, j)), o = g.scene, sex = /female/.test(path.basename(file)) ? 'female' : 'male';
  const clip = n => g.animations.find(a => a.name === `human_${sex}_${n}`);
  const B = {}, items = {}, body = [];
  o.traverse(x => { if (x.isBone) B[x.name] = x; if (/^wep_/.test(x.name) && x.isMesh) items[x.name] = x; if (x.isSkinnedMesh && /head_default|heavy_(armor|boots|helmet)/.test(x.name)) body.push(x); });
  const mixer = new THREE.AnimationMixer(o);
  const pose = (c, t) => { mixer.stopAllAction(); const a = mixer.clipAction(c); a.play(); mixer.setTime(t); o.updateMatrixWorld(true); };
  const wq = m => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(m.matrixWorld));
  const ax = (m, i) => { m.geometry.computeBoundingBox(); const s = m.geometry.boundingBox.getSize(new THREE.Vector3()); return [0, 1, 2].sort((a, b) => s.getComponent(a) - s.getComponent(b))[i]; };
  const basis = (a, c) => { const x = a.clone().normalize(), z = c.clone().sub(x.clone().multiplyScalar(c.dot(x))).normalize(), y = z.clone().cross(x); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); };
  const idle = clip('idle'), walk = clip('walk') ?? clip('run'), combat = clip('idle_combat_main_hand_melee'), two = clip('idle_combat_two_handed_melee');
  const out = {file: path.basename(file), sex, gait: walk?.name, shieldSplayDeg: SHIELD_SPLAY_DEG, relaxed: {}, clearance: {}, twoHand: null};
  // local rotation that gives world rotation W under the current pose: local = parentWorld^-1 * W
  const localFor = (m, W) => wq(m.parent).invert().multiply(W).normalize();
  const sw = items.wep_main_hand_sword_old, sh = items.wep_shield_old, th = items.wep_two_handed_sword;
  const authored = Object.fromEntries(Object.entries(items).map(([k, m]) => [k, m.quaternion.clone()]));
  if (sh && combat) { pose(combat, 0); const W = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), SHIELD_SPLAY_DEG * Math.PI / 180).multiply(wq(sh)); pose(idle, 0); out.relaxed.wep_shield_old = localFor(sh, W).toArray().map(v => +v.toFixed(5)); }
  if (sw) { pose(idle, 0); const q = wq(sw), L = ax(sw, 2), F = ax(sw, 0);
    const bb = sw.geometry.boundingBox, c = bb.getCenter(new THREE.Vector3()), sign = Math.sign(c.getComponent(L)) || 1;
    const blade0 = new THREE.Vector3().setComponent(L, sign).applyQuaternion(q), flat0 = new THREE.Vector3().setComponent(F, 1).applyQuaternion(q);
    const blade1 = new THREE.Vector3(...RELAXED_SWORD_BLADE).normalize(), flat1 = new THREE.Vector3(Math.sign(flat0.x) || 1, 0, 0);
    const R = basis(blade1, flat1).multiply(basis(blade0, flat0).invert()); out.relaxed.wep_main_hand_sword_old = localFor(sw, R.multiply(q)).toArray().map(v => +v.toFixed(5)); }
  // clearance: body vertices inside an item's (slightly shrunk) box = clipping. Gloves are the gripping hand: excluded.
  const v = new THREE.Vector3(), inv = new THREE.Matrix4();
  // The holding forearm and hand are inside any strapped or gripped item by design: vertices whose dominant bone is the
  // holding side's arm_lower / palm / finger chain are not counted.
  const holds = side => new RegExp(`^(arm_lower|palm|wep_pos|finger|thumb|index|middle|ring|pinky)\\w*_${side}$`);
  function inside(m, side, shrink = .9) { const bb = m.geometry.boundingBox, c = bb.getCenter(new THREE.Vector3()), h = bb.getSize(new THREE.Vector3()).multiplyScalar(shrink / 2); inv.copy(m.matrixWorld).invert(); let n = 0; const re = holds(side);
    for (const s of body) { if (!s.visible) continue; const p = s.geometry.attributes.position, si = s.geometry.attributes.skinIndex, sk = s.geometry.attributes.skinWeight, bones = s.skeleton.bones;
      for (let i = 0; i < p.count; i += 2) { let best = 0; for (let k = 1; k < 4; k++) if (sk.getComponent(i, k) > sk.getComponent(i, best)) best = k; if (re.test(bones[si.getComponent(i, best)]?.name ?? '')) continue;
        s.getVertexPosition(i, v); v.applyMatrix4(s.matrixWorld).applyMatrix4(inv).sub(c); if (Math.abs(v.x) < h.x && Math.abs(v.y) < h.y && Math.abs(v.z) < h.z) n++; } }
    return n; }
  const apply = set => { for (const [k, m] of Object.entries(items)) m.quaternion.copy(set === 'authored' || !out.relaxed[k] ? authored[k] : new THREE.Quaternion(...out.relaxed[k])); };
  for (const set of ['authored', 'relaxed']) { apply(set); const r = {};
    for (const [k, side] of [['wep_shield_old', 'L'], ['wep_main_hand_sword_old', 'R']]) { if (!items[k]) continue; pose(idle, 0); const per = [inside(items[k], side)];
      for (let i = 0; i < 16; i++) { pose(walk, walk.duration * i / 16); per.push(inside(items[k], side)); } r[k] = {worst: Math.max(...per), idle: per[0], gait: per.slice(1).join(' ')}; }
    out.clearance[set] = r; }
  apply('relaxed');
  if (th && two) { pose(two, two.duration * .25); const q = wq(th), L = ax(th, 2), p0 = new THREE.Vector3().setFromMatrixPosition(th.matrixWorld), d = new THREE.Vector3().setComponent(L, 1).applyQuaternion(q);
    const pal = s => new THREE.Vector3().setFromMatrixPosition(B['palm_' + s].matrixWorld).sub(p0), off = s => { const a = pal(s), t = a.dot(d); return {along: +t.toFixed(3), off: +a.sub(d.clone().multiplyScalar(t)).length().toFixed(3)}; };
    const size = th.geometry.boundingBox.getSize(new THREE.Vector3()).getComponent(L) * new THREE.Vector3().setFromMatrixScale(th.matrixWorld).x;
    out.twoHand = {clip: two.name, length: +size.toFixed(3), palmR: off('R'), palmL: off('L'), bodyClip: inside(th, 'R')}; }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) console.log(JSON.stringify(await fit(process.argv[2]), null, 1));
