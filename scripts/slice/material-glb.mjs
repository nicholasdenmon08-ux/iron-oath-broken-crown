#!/usr/bin/env node
// Vertical slice round 2 (lane #27b): carry a Poly Haven PBR texture set (CC0, 1K JPEGs: diff / nor_gl / arm) to the
// dev page through the existing verified model route, as one 1 m quad whose glTF material holds the three maps
// (baseColor, normal, occlusion + metallicRoughness from the ARM image: glTF ORM order). The images are embedded
// byte-for-byte (no re-encoding); the page reads the maps off the material and tiles them on the road.
//   node scripts/slice/material-glb.mjs <setDir> <name> <out.glb> [res=1k]     e.g. .../polyhaven-dirt_floor dirt_floor out.glb
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {embedImages} from './embed-glb-textures.mjs';

export function materialGlb(name, readImage, res = '1k') {
  const f32 = a => Buffer.from(new Float32Array(a).buffer), u16 = a => Buffer.from(new Uint16Array(a).buffer);
  const pos = f32([-.5, 0, -.5, .5, 0, -.5, .5, 0, .5, -.5, 0, .5]), nor = f32([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), uv = f32([0, 0, 1, 0, 1, 1, 0, 1]), idx = u16([0, 2, 1, 0, 3, 2]);
  const bin = Buffer.concat([pos, nor, uv, idx]);
  const g = {asset: {version: '2.0', generator: 'iron-oath slice material-glb'}, scene: 0, scenes: [{nodes: [0]}], nodes: [{mesh: 0, name}],
    meshes: [{name, primitives: [{attributes: {POSITION: 0, NORMAL: 1, TEXCOORD_0: 2}, indices: 3, material: 0}]}],
    materials: [{name, pbrMetallicRoughness: {baseColorTexture: {index: 0}, metallicRoughnessTexture: {index: 2}, metallicFactor: 1, roughnessFactor: 1}, normalTexture: {index: 1}, occlusionTexture: {index: 2}}],
    textures: [{source: 0, sampler: 0}, {source: 1, sampler: 0}, {source: 2, sampler: 0}], samplers: [{wrapS: 10497, wrapT: 10497, magFilter: 9729, minFilter: 9987}],
    images: [{uri: `${name}_diff_${res}.jpg`}, {uri: `${name}_nor_gl_${res}.jpg`}, {uri: `${name}_arm_${res}.jpg`}],
    buffers: [{byteLength: bin.length}],
    bufferViews: [{buffer: 0, byteOffset: 0, byteLength: 48}, {buffer: 0, byteOffset: 48, byteLength: 48}, {buffer: 0, byteOffset: 96, byteLength: 32}, {buffer: 0, byteOffset: 128, byteLength: 12}],
    accessors: [{bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [-.5, 0, -.5], max: [.5, 0, .5]}, {bufferView: 1, componentType: 5126, count: 4, type: 'VEC3'},
      {bufferView: 2, componentType: 5126, count: 4, type: 'VEC2'}, {bufferView: 3, componentType: 5123, count: 6, type: 'SCALAR'}]};
  let json = Buffer.from(JSON.stringify(g)); if (json.length % 4) json = Buffer.concat([json, Buffer.alloc(4 - json.length % 4, 0x20)]);
  const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8), b4 = bin.length % 4 ? Buffer.concat([bin, Buffer.alloc(4 - bin.length % 4)]) : bin;
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + json.length + 8 + b4.length, 8);
  jh.writeUInt32LE(json.length, 0); jh.writeUInt32LE(0x4e4f534a, 4); bh.writeUInt32LE(b4.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return embedImages(Buffer.concat([head, jh, json, bh, b4]), readImage);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dir, name, out, res = '1k'] = process.argv.slice(2);
  if (!dir || !name || !out) { console.error('usage: material-glb.mjs <setDir> <name> <out.glb>'); process.exit(2); }
  const glb = materialGlb(name, f => readFileSync(join(dir, f)), res);
  mkdirSync(dirname(out), {recursive: true}); writeFileSync(out, glb); console.log(out, glb.length, 'bytes');
}
