// three.js for the immersive travel view (lane #25; owner decision 2: Three.js, lazy-loaded, layered fallback).
// Pinned: three@0.187.0 (r187), MIT, from the official npm registry only.
//   tarball  https://registry.npmjs.org/three/-/three-0.187.0.tgz
//   sha256   ff540832ded0cfe919764d24a3d88f3e2a05f23303f876423e4f893841e90728
//   sha1     face29ee2de9bcc31a1b573a76f224e35e0b2894 (matches the registry's dist.shasum)
//   sha512   Qiu7R+Cmh8CstZsY1uJOSWnVlfo7ZtNLV7mF8Jltk3LB3AtDu9cRZlcnRKkAk8Y4z6KKw35z7Y7Urd7jWY8etA== (dist.integrity)
// Served under /vendor/three/ like maplibre and phaser (server.js). Only the files listed here are served, and
// only when their bytes match the pinned sha256: a changed or upgraded node_modules copy is refused, not served.
// Addons import the bare specifier 'three'; it is rewritten to the served module path, so no import map (and no
// inline script under the CSP) is needed. Nothing in the game imports these yet.
import {readFileSync, existsSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';

export const THREE_VERSION = '0.187.0';
export const THREE_BASE = '/vendor/three/';
export const THREE_FILES = Object.freeze({
  'three.module.js': {path: 'build/three.module.js', sha256: '104f56145899722094556490d787aae0617cc2fc3382f31df02d724ea1aee341'},
  'three.core.js': {path: 'build/three.core.js', sha256: '613e370f76638fdef83926642bf256dc9615684922de1ce1f63a8583e5d78578'},
  'addons/objects/Sky.js': {path: 'examples/jsm/objects/Sky.js', sha256: '34121b60a3bd9adc004a5a637f6135e9d2b72757eeb9e476ae1988fe2db6a9fb'},
  'addons/loaders/GLTFLoader.js': {path: 'examples/jsm/loaders/GLTFLoader.js', sha256: '532ac726e120039acbcd6cf54328c57acbf7b438176afaa6951257126d11bff1'},
  'addons/utils/BufferGeometryUtils.js': {path: 'examples/jsm/utils/BufferGeometryUtils.js', sha256: '7bda2a8ba836b2bcf67cb938d4b9e1bb5d1b1bc616817103ed858c0b58296ce7'},
  'addons/utils/SkeletonUtils.js': {path: 'examples/jsm/utils/SkeletonUtils.js', sha256: 'b1632a703206c3d830de9fcbe515696770d04b71a15ee6b50afa6d2c3298c86f'},
});

const cache = new Map();
// {body, gz, sha256} for a served name (the part after /vendor/three/), or {error} / null when it is not served.
export function threeAsset(name, root = new URL('./node_modules/three/', import.meta.url)) {
  const f = Object.hasOwn(THREE_FILES, name) ? THREE_FILES[name] : null; if (!f) return null;
  const key = String(root) + name; if (cache.has(key)) return cache.get(key);
  const file = new URL(f.path, root);
  if (!existsSync(file)) return {error: 'three.js ' + THREE_VERSION + ' is not installed'};
  const raw = readFileSync(file);
  if (createHash('sha256').update(raw).digest('hex') !== f.sha256) return {error: name + ' does not match the pinned three.js ' + THREE_VERSION};
  const body = name.startsWith('addons/') ? Buffer.from(raw.toString('utf8').replace(/(from\s*)(['"])three\2/g, `$1$2${THREE_BASE}three.module.js$2`)) : raw;
  const out = {body, gz: gzipSync(body, {level: 9}), sha256: f.sha256};
  cache.set(key, out);
  return out;
}

// The dev-only travel-scene spike (dev/travel-scene.*, three-loader.js): served only when IMMERSIVE_DEV=yes, and never
// on Railway even then. Off by default everywhere. Returns {path, type} or null.
const DEV_FILES = Object.freeze({'/dev/travel-scene.html': ['dev/travel-scene.html', 'text/html; charset=utf-8'], '/dev/travel-scene.js': ['dev/travel-scene.js', 'text/javascript; charset=utf-8'],
  '/dev/travel-scene.css': ['dev/travel-scene.css', 'text/css; charset=utf-8'], '/dev/three-loader.js': ['three-loader.js', 'text/javascript; charset=utf-8']});
export function immersiveDevEnabled(env) { return env?.IMMERSIVE_DEV === 'yes' && !env.RAILWAY_ENVIRONMENT && !env.RAILWAY_ENVIRONMENT_NAME && !env.RAILWAY_SERVICE_ID; }
export function immersiveDevFile(url, env) {
  if (!immersiveDevEnabled(env) || !Object.hasOwn(DEV_FILES, url)) return null;
  const [rel, type] = DEV_FILES[url];
  return {path: new URL('./' + rel, import.meta.url), type};
}
