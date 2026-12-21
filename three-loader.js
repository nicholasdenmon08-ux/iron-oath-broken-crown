// Lazy loader for the immersive travel view (lane #25). NOT imported by any page yet: the travel view will call
// loadThree() only when the player enters it, so three.js (/vendor/three/, three-vendor.js) never costs the atlas
// or the phone anything until then.
//
// Layered fallback (owner decision 2), decided before any download:
//   'three'   - WebGL2 on a hardware GPU, and three.js loaded: the 3D chase view.
//   'diorama' - WebGL (1 or 2) but a software renderer, an old GPU without WebGL2, or three.js failed to load:
//               the Phaser 2.5D diorama (game-engine.js), which also serves as the low tier.
//   'atlas'   - no WebGL at all: stay on the atlas; the journey continues exactly the same (Right of Absence).
// The same SOFTWARE_GL rule as atlas-client.js. No state is changed by any tier: the world runs without the view.
export const SOFTWARE_GL = /swiftshader|llvmpipe|softpipe|software|basic render/i;
export const THREE_MODULE = '/vendor/three/three.module.js';
export const THREE_ADDONS = Object.freeze({sky: '/vendor/three/addons/objects/Sky.js', gltf: '/vendor/three/addons/loaders/GLTFLoader.js'});

// What this device can do, without loading anything. doc: a Document (injectable for tests).
export function probeGraphics(doc = globalThis.document) {
  try {
    const c = doc?.createElement?.('canvas'); if (!c) return {webgl: 0, renderer: null, software: false};
    const gl2 = c.getContext('webgl2'), gl = gl2 ?? c.getContext('webgl');
    if (!gl) return {webgl: 0, renderer: null, software: false};
    const d = gl.getExtension('WEBGL_debug_renderer_info'), renderer = String((d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return {webgl: gl2 ? 2 : 1, renderer, software: SOFTWARE_GL.test(renderer)};
  } catch { return {webgl: 0, renderer: null, software: false}; }
}

// The tier for a probe result, before loading.
export function chooseTier(p) { return !p?.webgl ? 'atlas' : p.webgl < 2 || p.software ? 'diorama' : 'three'; }

let pending = null;
// Load three.js (and the named addons) once. Resolves {tier: 'three', THREE, addons} or {tier: 'diorama'|'atlas', reason}.
// importer is injectable for tests; it defaults to the browser's dynamic import.
export function loadThree({addons = ['sky'], probe = probeGraphics(), importer = u => import(u)} = {}) {
  const tier = chooseTier(probe);
  if (tier !== 'three') return Promise.resolve({tier, reason: !probe?.webgl ? 'no-webgl' : probe.software ? 'software-gl' : 'no-webgl2', probe});
  pending ??= (async () => {
    const THREE = await importer(THREE_MODULE), out = {};
    for (const k of addons) { const url = THREE_ADDONS[k]; if (url) out[k] = await importer(url); }
    return {tier: 'three', THREE, addons: out, probe};
  })().catch(e => { pending = null; return {tier: 'diorama', reason: 'load-failed', error: String(e?.message ?? e), probe}; });
  return pending;
}
