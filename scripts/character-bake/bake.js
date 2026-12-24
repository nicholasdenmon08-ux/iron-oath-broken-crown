// Runs in a browser page (scripts/character-bake/run.mjs). Renders one rigged CC0 body and every wearable piece as aligned transparent
// sheets: rows idle/walk x front/3q/side, six columns. Each piece is drawn with the body as an unseen occluder, so an arm in front hides it.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
const W = 200, H = 350, PPM = 172, FOOT = 334, VIEWS = [['front', 0], ['3q', 45], ['side', 90]], ROWS = ['idle-front', 'idle-3q', 'idle-side', 'walk-front', 'walk-3q', 'walk-side'], COLS = 6;
const M = 110, WW = W + 2 * M; // drawn with a margin, so a long weapon is not cut at the frame's edge; a box may then start left of the frame (negative x)
const load = u => new Promise((r, j) => new GLTFLoader().load(u, r, undefined, j));
const V = (x, y, z) => new THREE.Vector3(x, y, z);

window.bake = async ({sex, hair, head}) => {
  const P = `human_${sex}_`, kit = await load('/kit.glb'), walkKit = await load('/walk.glb'), root = kit.scene, scene = new THREE.Scene(), turn = new THREE.Group(); scene.add(turn); turn.add(root);
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x5a5048, 1.5)); const key = new THREE.DirectionalLight(0xfff0d8, 2.3); key.position.set(-2, 4, 5); scene.add(key); const rim = new THREE.DirectionalLight(0xbcd0ff, .7); rim.position.set(3, 3, -4); scene.add(rim);
  const renderer = new THREE.WebGLRenderer({alpha: true, antialias: true, preserveDrawingBuffer: true}); renderer.setPixelRatio(1); renderer.setSize(WW * 2, H * 2); renderer.localClippingEnabled = true; renderer.setClearColor(0, 0);
  const cam = new THREE.OrthographicCamera(-WW / 2 / PPM, WW / 2 / PPM, FOOT / PPM, (FOOT - H) / PPM, .1, 20); cam.position.set(0, .35, 6); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
  const all = {}; root.traverse(o => { if (o.isMesh || o.isSkinnedMesh) { all[o.name] ??= o; o.frustumCulled = false; o.visible = false; } });
  const bone = n => root.getObjectByName(n), mesh = n => { const m = all[n]; if (!m) throw Error('no mesh ' + n + ' in ' + Object.keys(all).join(' ')); return m; };
  const mixer = new THREE.AnimationMixer(root), clip = (g, n) => mixer.clipAction(g.animations.find(a => a.name === P + n)), idle = clip(kit, 'idle'), walk = clip(walkKit, 'walk'), span = walk.getClip().duration;
  const pose = (row, col) => { mixer.stopAllAction(); const a = row < 3 ? idle : walk; a.reset().play(); mixer.setTime(row < 3 ? 0 : span * col / COLS); turn.rotation.y = VIEWS[row % 3][1] * Math.PI / 180; scene.updateMatrixWorld(true); };
  pose(0, 0); { const b = new THREE.Box3().setFromObject(mesh(P + head), true); root.scale.multiplyScalar(1.74 / b.max.y); pose(0, 0); } // the kit's own units, made a person's height
  const at = n => bone(n).getWorldPosition(V(0, 0, 0)), headBox = new THREE.Box3().setFromObject(mesh(P + head), true), hc = headBox.getCenter(V(0, 0, 0)), hs = headBox.getSize(V(0, 0, 0)), top = headBox.max.y, hip = at('pelvis').y, sho = at('arm_upper_L'), palm = at('palm_R');
  const mat = (color, metalness = 0, roughness = .9, extra = {}) => new THREE.MeshStandardMaterial({color, metalness, roughness, side: THREE.DoubleSide, ...extra});
  const STEEL = mat('#aab2ba', .55, .42), IRON = mat('#878c90', .5, .55), LEATHER = mat('#6a4428'), LINEN = mat('#d9cfb6'), WOOL = mat('#5c4a38'), ASH = mat('#8a6a42'), CLOTH = mat('#ffffff'), GOLD = mat('#d4a93a', .6, .4);
  const on = (b, geo, m, x, y, z, rot = [0, 0, 0], sc = [1, 1, 1]) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(...rot); o.scale.set(...sc); o.frustumCulled = false; o.visible = false; scene.add(o); o.updateMatrixWorld(true); bone(b).attach(o); return o; };
  const lathe = pts => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 28), r = Math.max(hs.x, hs.z) / 2;
  // the same skinned cloth or armour in another colour, optionally only part of it, optionally a little larger
  const recolour = (n, color, {below = null, above = null, wide = null, puff = 0, metal = 0, rough = .9, map = true} = {}) => { const src = mesh(P + n), m = src.material.clone(); m.color.set(color); m.metalness = metal; m.roughness = rough; if (!map) m.map = null; m.side = THREE.DoubleSide;
    m.clippingPlanes = [...(below !== null ? [new THREE.Plane(V(0, -1, 0), below)] : []), ...(above !== null ? [new THREE.Plane(V(0, 1, 0), -above)] : [])]; m.userData.wide = wide;
    m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${puff.toFixed(4)};`); }; m.customProgramCacheKey = () => 'puff' + puff;
    const o = src.clone(); o.material = m; o.visible = false; o.frustumCulled = false; src.parent.add(o); if (src.isSkinnedMesh) o.bind(src.skeleton, src.bindMatrix); return o; };
  const pole = (len, headParts, y0 = .04) => { const x = palm.x, z = palm.z + .03, parts = [on('palm_R', new THREE.CylinderGeometry(.014, .014, len, 10), ASH, x, y0 + len / 2, z)]; for (const [g, m, dy, dx = 0, rot = [0, 0, 0], sc] of headParts) parts.push(on('palm_R', g, m, x + dx, y0 + len + dy, z, rot, sc)); return parts; };
  const blade = (w, h) => { const s = new THREE.Shape(); s.moveTo(0, -h * .18); s.quadraticCurveTo(w * .6, -h * .2, w, -h * .75); s.quadraticCurveTo(w * 1.15, 0, w, h * .4); s.quadraticCurveTo(w * .5, h * .2, 0, h * .18); return new THREE.ExtrudeGeometry(s, {depth: .012, bevelEnabled: false}); };
  const sword = () => { const x = palm.x, y = palm.y - .055, z = palm.z + .03, a = 1.95, f = V(0, Math.cos(a), Math.sin(a)), put = (g, m, d) => on('palm_R', g, m, x, y + f.y * d, z + f.z * d, [a, 0, 0]), s = new THREE.Shape(); s.moveTo(-.026, 0); s.lineTo(-.019, .66); s.lineTo(0, .76); s.lineTo(.019, .66); s.lineTo(.026, 0);
    return [put(new THREE.ExtrudeGeometry(s, {depth: .007, bevelEnabled: false}).translate(0, 0, -.0035).rotateY(Math.PI / 2), STEEL, .07), put(new THREE.BoxGeometry(.03, .026, .2), IRON, .06), put(new THREE.CylinderGeometry(.014, .014, .15, 10), LEATHER, -.02), put(new THREE.SphereGeometry(.027, 12, 10), IRON, -.11)]; };
  const cone = new THREE.ConeGeometry(.026, .17, 8), cap = [[0, .115], [r * .55, .1], [r * .92, .05], [r * 1.06, 0], [r * 1.08, -.035]];
  const cloakGeo = () => { const g = new THREE.CylinderGeometry(.19, .36, sho.y - .28, 28, 8, true, Math.PI * .56, Math.PI * .88), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getZ(i)), d = 1 + .045 * Math.sin(a * 13) * (.5 - p.getY(i) / (sho.y - .28)); p.setX(i, p.getX(i) * d); p.setZ(i, p.getZ(i) * d); } g.computeVertexNormals(); return g; };
  const torsoAt = at('torso'), skirt = on('pelvis', new THREE.CylinderGeometry(.165, .25, .46, 26, 1, true), CLOTH, at('pelvis').x, hip - .16, at('pelvis').z, [0, 0, 0], [1.02, 1, .82]);
  const pads = m => [['L', 1], ['R', -1]].flatMap(([s]) => { const p = at('arm_upper_' + s); return [0, 1].map(i => on('arm_upper_' + s, new THREE.SphereGeometry(.088 - i * .008, 18, 10, 0, Math.PI * 2, 0, Math.PI * .55), m, p.x + Math.sign(p.x) * (.012 + i * .02), p.y - .005 - i * .045, p.z, [0, 0, -Math.sign(p.x) * .55])); });
  const skin = ['light_boots_2', 'hands_default', hair, head].map(n => mesh(P + n)), clothes = [mesh(P + 'light_armor_2')];
  if (sex === 'female') { const wool = mat('#75583a'); clothes.push(recolour('light_armor_2', '#75583a', {above: hip - .02, puff: .02, map: false}), on('pelvis', new THREE.CylinderGeometry(.145, .2, .34, 26, 1, true), wool, at('pelvis').x, hip - .1, at('pelvis').z, [0, 0, 0], [1.04, 1, .86])); } // a loose wool tunic to mid-thigh
  const base = [...clothes, ...skin];
  // a linen cap that leaves the face open: crown, sides and nape, and a band under the chin
  const coif = () => { const m = mat('#efe6cf'), R = r * 1.1, sy = Math.max(1, hs.y / 2 / R * 1.04), open = .98, at3 = [hc.x, hc.y + .006, hc.z - .004], sc = [1, sy, 1]; return [on('head', new THREE.SphereGeometry(R, 36, 12, 0, Math.PI * 2, 0, Math.PI * .3), m, ...at3, [0, 0, 0], sc),
    on('head', new THREE.SphereGeometry(R, 36, 16, Math.PI / 2 + open, Math.PI * 2 - 2 * open, Math.PI * .28, Math.PI * .5), m, ...at3, [0, 0, 0], sc), on('head', new THREE.TorusGeometry(R * .9, .007, 8, 40), m, hc.x, hc.y + .002, hc.z + r * .12, [0, 0, 0], [1, sy * 1.06, 1])]; };
  // a conical open helm with a brow band and a bar down the nose
  const nasal = () => [on('head', lathe([[0, .185], [r * .22, .165], [r * .62, .11], [r * .94, .045], [r * 1.08, -.01], [r * 1.09, -.035]]), STEEL, hc.x, top - .045, hc.z), on('head', new THREE.TorusGeometry(r * 1.09, .009, 8, 36), IRON, hc.x, top - .078, hc.z, [Math.PI / 2, 0, 0]), on('head', new THREE.BoxGeometry(.024, .1, .012), IRON, hc.x, top - .122, hc.z + r * 1.12)];
  const MAIL = mat('#a9b0b8', .55, .5), skirtOf = (m, a, b, len) => on('pelvis', new THREE.CylinderGeometry(a, b, len, 28, 1, true), m, at('pelvis').x, hip + .07 - len / 2, at('pelvis').z, [0, 0, 0], [1.04, 1, .88]);
  const over = m => sex === 'female' ? [skirtOf(m, .15, .222, .37)] : []; // hers is worn over a longer tunic: the armour's own skirt covers it
  const layers = {
    'head:coif': {slot: 'head', part: 'coif', z: 40, show: coif(), hide: [...clothes, ...['light_boots_2', 'hands_default', head].map(n => mesh(P + n))]},
    'head:kettle': {slot: 'head', part: 'kettle', z: 40, show: [on('head', lathe([...cap, [r * 1.62, -.075], [r * 1.64, -.085], [r * 1.05, -.05]]), IRON, hc.x, top - .035, hc.z)]},
    'head:nasal': {slot: 'head', part: 'nasal', z: 40, show: nasal()},
    'head:greathelm': {slot: 'head', part: 'greathelm', z: 40, show: [on('head', lathe([[0, .15], [r * .9, .14], [r * 1.12, .1], [r * 1.18, -.05], [r * 1.1, -.2]]), STEEL, hc.x, hc.y + .015, hc.z), on('head', new THREE.BoxGeometry(r * 1.9, .014, .02), mat('#14110e'), hc.x, hc.y + .035, hc.z + r * 1.13), on('head', new THREE.BoxGeometry(.018, .22, .02), GOLD, hc.x, hc.y - .05, hc.z + r * 1.16), ...[-1, 1].flatMap(s => [0, 1, 2].map(i => on('head', new THREE.SphereGeometry(.007, 6, 6), mat('#14110e'), hc.x + s * (.035 + (i % 2) * .02), hc.y - .05 - i * .028, hc.z + r * 1.1)))]},
    'torso:tunic': {slot: 'torso', part: 'tunic', z: 20, show: [recolour('light_armor_2', '#8fa3c4', {above: hip - .02, puff: sex === 'female' ? .024 : .004, map: sex !== 'female'})]},
    'torso:gambeson': {slot: 'torso', part: 'gambeson', z: 20, show: [recolour('medium_armor', '#e9dcc0'), ...over(mat('#474b2c'))]},
    'torso:hauberk': {slot: 'torso', part: 'hauberk', z: 20, show: [recolour('light_armor_2', '#a9b0b8', {above: hip - .02, puff: sex === 'female' ? .03 : .014, map: false, metal: .55, rough: .5}), skirtOf(MAIL, .17, .235, .33)], mail: true},
    'torso:plates': {slot: 'torso', part: 'plates', z: 20, show: [mesh(P + 'heavy_armor'), ...over(mat('#9c988f', .35, .55))]},
    'shoulders:pauldron:leather': {slot: 'shoulders', part: 'pauldron', z: 26, show: pads(LEATHER)}, 'shoulders:pauldron:steel': {slot: 'shoulders', part: 'pauldron', z: 26, show: pads(STEEL)},
    'arms:bracer:leather': {slot: 'arms', part: 'bracer', z: 24, show: [recolour('medium_gloves', '#c98f5e', {map: true})]}, 'arms:bracer:steel': {slot: 'arms', part: 'bracer', z: 24, show: [mesh(P + 'heavy_gloves')]},
    'hands:glove:wool': {slot: 'hands', part: 'glove', z: 23, show: [recolour('hands_default', '#6b5a48', {map: false, puff: .004})]}, 'hands:glove:steel': {slot: 'hands', part: 'glove', z: 25, show: [recolour('hands_default', '#aab2ba', {map: false, puff: .007, metal: .55, rough: .42})]},
    'legs:hose:wool': {slot: 'legs', part: 'hose', z: 16, show: [recolour('light_armor_2', '#7c4a44', {below: hip + .03, puff: .003, map: false})]}, 'legs:hose:mail': {slot: 'legs', part: 'hose', z: 22, show: [recolour('light_armor_2', '#a9b0b8', {below: hip + .02, puff: .008, map: false, metal: .55, rough: .5})], mail: true},
    'feet:shoe': {slot: 'feet', part: 'shoe', z: 18, show: [mesh(P + 'light_boots')]}, 'feet:boot': {slot: 'feet', part: 'boot', z: 24, show: [mesh(P + 'medium_boots')]},
    'cloak:cloak': {slot: 'cloak', part: 'cloak', z: 28, show: [on('torso', cloakGeo(), mat('#5a3a30'), torsoAt.x, (sho.y + .02 + .3) / 2, torsoAt.z - .01), on('torso', new THREE.TorusGeometry(.105, .03, 8, 24), mat('#5a3a30'), torsoAt.x, sho.y + .055, torsoAt.z, [Math.PI / 2, 0, 0], [1.25, 1, 1])]},
    'cloak:surcoat': {slot: 'cloak', part: 'surcoat', z: 28, arms: true, show: [recolour('light_armor_2', '#ffffff', {above: hip - .02, wide: Math.abs(sho.x) + .035, puff: .038, map: false}), skirt]},
    'main:sword': {slot: 'main', part: 'sword', z: 34, show: sword()},
    'main:axe': {slot: 'main', part: 'axe', z: 34, show: pole(.74, [[blade(.15, .2), IRON, -.08, 0, [0, Math.PI, 0]]], palm.y - .2)}, 'main:spear': {slot: 'main', part: 'spear', z: 34, show: pole(1.72, [[cone, STEEL, .07]])},
    'main:pollaxe': {slot: 'main', part: 'pollaxe', z: 34, show: pole(1.55, [[cone, STEEL, .08], [blade(.14, .19), STEEL, -.05, 0, [0, Math.PI, 0]], [new THREE.BoxGeometry(.08, .05, .05), STEEL, -.05, .05]])},
    'off:round': {slot: 'off', part: 'round', z: 36, arms: true, shield: 'round'}, 'off:heater': {slot: 'off', part: 'heater', z: 36, arms: true, shield: 'heater'},
    'accessory:belt': {slot: 'accessory', part: 'belt', z: 30, show: [on('pelvis', new THREE.TorusGeometry(.155, .017, 8, 30), LEATHER, at('pelvis').x, hip + .07, at('pelvis').z, [Math.PI / 2, 0, 0], [1.08, .84, 1.6]), on('pelvis', new THREE.BoxGeometry(.075, .09, .05), LEATHER, at('pelvis').x + .1, hip + .01, at('pelvis').z + .13)]},
  };
  { // shields are carried on the forearm, face outward
    const p = at('palm_L'), f = V(p.x + .05, p.y + .13, p.z + .05), heater = new THREE.Shape(); heater.moveTo(-.2, .25); heater.lineTo(.2, .25); heater.lineTo(.2, .02); heater.quadraticCurveTo(.18, -.2, 0, -.33); heater.quadraticCurveTo(-.18, -.2, -.2, .02);
    const make = (g, trim) => [on('arm_lower_L', g, CLOTH, f.x, f.y, f.z, [0, .5, 0]), ...(trim ? [on('arm_lower_L', trim, IRON, f.x, f.y, f.z, [0, .5, 0])] : [])];
    layers['off:heater'].show = make(new THREE.ExtrudeGeometry(heater, {depth: .022, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 2}));
    layers['off:round'].show = make(new THREE.CylinderGeometry(.27, .27, .022, 36).rotateX(Math.PI / 2), new THREE.TorusGeometry(.27, .012, 8, 40));
  }
  const mailTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 6; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 6, 6); g.strokeStyle = '#777'; g.beginPath(); g.arc(1.5, 1.5, 1.3, 0, 7); g.moveTo(5.8, 4.5); g.arc(4.5, 4.5, 1.3, 0, 7); g.stroke(); return c; })();
  const unseen = new THREE.MeshBasicMaterial({colorWrite: false}), cell = document.createElement('canvas'); cell.width = WW; cell.height = H; const cc = cell.getContext('2d', {willReadFrequently: true});
  const wides = o => { const w = o.material?.userData?.wide; if (w == null) return; const q = turn.rotation.y, a = V(Math.cos(q), 0, -Math.sin(q)), keep = o.material.clippingPlanes.filter(p => !p.side); const p1 = new THREE.Plane(a.clone().negate(), w), p2 = new THREE.Plane(a, w); p1.side = p2.side = true; o.material.clippingPlanes = [...keep, p1, p2]; };
  const render = (show, hide) => { const was = new Map(); for (const o of hide) { was.set(o, o.material); o.material = unseen; o.visible = true; o.renderOrder = -1; } for (const o of show) { wides(o); o.visible = true; o.renderOrder = 1; }
    renderer.clear(); renderer.render(scene, cam); cc.clearRect(0, 0, WW, H); cc.imageSmoothingQuality = 'high'; cc.drawImage(renderer.domElement, 0, 0, WW, H); for (const o of [...show, ...hide]) o.visible = false; for (const [o, m] of was) o.material = m; };
  const boundsOf = d => { let x0 = WW, y0 = H, x1 = -1, y1 = -1; for (let y = 0; y < H; y++) for (let x = 0; x < WW; x++) if (d[(y * WW + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1]; };
  const sheet = (show, hide, {mail = false, arms = false} = {}) => { const full = document.createElement('canvas'); full.width = WW * COLS; full.height = H * ROWS.length; const g = full.getContext('2d'), boxes = {}; let u = null;
    for (let row = 0; row < ROWS.length; row++) for (let col = 0; col < (row < 3 ? 1 : COLS); col++) { pose(row, col); render(show, hide);
      if (mail) { cc.globalCompositeOperation = 'source-atop'; cc.globalAlpha = .55; cc.globalCompositeOperation = 'multiply'; const keep = cc.getImageData(0, 0, WW, H); cc.fillStyle = cc.createPattern(mailTex, 'repeat'); cc.fillRect(0, 0, WW, H); const now = cc.getImageData(0, 0, WW, H); for (let i = 3; i < now.data.length; i += 4) now.data[i] = keep.data[i]; cc.putImageData(now, 0, 0); cc.globalAlpha = 1; cc.globalCompositeOperation = 'source-over'; }
      const b = boundsOf(cc.getImageData(0, 0, WW, H).data); if (b) { if (arms) boxes[row + ',' + col] = [b[0] - M, ...b.slice(1)]; u = u ? [Math.min(u[0], b[0]), Math.min(u[1], b[1]), Math.max(u[2], b[0] + b[2]), Math.max(u[3], b[1] + b[3])] : [b[0], b[1], b[0] + b[2], b[1] + b[3]]; } g.drawImage(cell, col * WW, row * H); }
    if (!u) return null; const box = [u[0], u[1], u[2] - u[0], u[3] - u[1]], out = document.createElement('canvas'); out.width = box[2] * COLS; out.height = box[3] * ROWS.length; const o = out.getContext('2d');
    for (let row = 0; row < ROWS.length; row++) for (let col = 0; col < COLS; col++) o.drawImage(full, col * WW + box[0], row * H + box[1], box[2], box[3], col * box[2], row * box[3], box[2], box[3]); return {png: out.toDataURL('image/webp', .9).split(',')[1], box: [box[0] - M, ...box.slice(1)], ...(arms ? {arms: boxes} : {})}; };
  const out = {spec: {frame: [W, H], pxPerM: PPM, footY: FOOT, rows: ROWS, walkFrames: COLS}, base: sheet(base, []), layers: {}, empty: []}, limbs = base;
  for (const [k, l] of Object.entries(layers)) { const hide = l.hide ?? (l.slot === 'head' ? clothes : l.slot === 'torso' && l.part !== 'tunic' ? skin : limbs), // the face hides the inside of an open cap; // armour covers the clothes under it
      s = sheet(l.show, hide, l); if (!s) out.empty.push(k); else out.layers[k] = {slot: l.slot, part: l.part, z: l.z, transparent: true, ...s}; }
  return out;
};
window.ready = true;
