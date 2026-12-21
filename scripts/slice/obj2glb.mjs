#!/usr/bin/env node
// Vertical slice (lane #27): convert a flat-colour OBJ + MTL (e.g. the Quaternius CC0 Medieval Village Pack) into a
// self-contained GLB with one primitive per material (baseColorFactor from Kd). Geometry is copied as authored:
// polygons are fan-triangulated, nothing is remodelled. No textures are read (these kits have none).
//   node scripts/slice/obj2glb.mjs <srcDir> <outDir> [names…]   (names without extension; default: every .obj)
import {readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync} from 'node:fs';
import {join} from 'node:path';

export function parseMtl(text) {
  const out = {}; let cur = null;
  for (const line of text.split(/\r?\n/)) {
    const [k, ...r] = line.trim().split(/\s+/);
    if (k === 'newmtl') out[cur = r.join(' ')] = {kd: [0.8, 0.8, 0.8], d: 1};
    else if (cur && k === 'Kd') out[cur].kd = r.slice(0, 3).map(Number);
    else if (cur && k === 'd') out[cur].d = Number(r[0]);
  }
  return out;
}

export function objToGlb(objText, mtl = {}) {
  const v = [], vn = [], groups = new Map(); let mat = 'default';
  const group = m => { if (!groups.has(m)) groups.set(m, {pos: [], nor: [], idx: [], key: new Map()}); return groups.get(m); };
  for (const line of objText.split(/\r?\n/)) {
    const t = line.trim(); if (!t || t[0] === '#') continue;
    const [k, ...r] = t.split(/\s+/);
    if (k === 'v') v.push(r.slice(0, 3).map(Number));
    else if (k === 'vn') vn.push(r.slice(0, 3).map(Number));
    else if (k === 'usemtl') mat = r.join(' ');
    else if (k === 'f') {
      const g = group(mat), ids = r.map(c => {
        const [a, , n] = c.split('/'), vi = (+a < 0 ? v.length + +a : +a - 1), ni = n ? (+n < 0 ? vn.length + +n : +n - 1) : -1, key = vi + '/' + ni;
        if (!g.key.has(key)) { g.key.set(key, g.pos.length / 3); g.pos.push(...v[vi]); g.nor.push(...(ni >= 0 ? vn[ni] : [0, 1, 0])); }
        return g.key.get(key);
      });
      for (let i = 1; i + 1 < ids.length; i++) g.idx.push(ids[0], ids[i], ids[i + 1]);
    }
  }
  const chunks = [], views = [], accessors = [], materials = [], primitives = []; let off = 0;
  const push = (arr, Type, target) => { const b = Buffer.from(new Type(arr).buffer); views.push({buffer: 0, byteOffset: off, byteLength: b.length, target}); chunks.push(b); off += b.length; const pad = (4 - off % 4) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } return views.length - 1; };
  for (const [name, g] of groups) {
    if (!g.idx.length) continue;
    const lo = [0, 1, 2].map(i => Math.min(...g.pos.filter((_, j) => j % 3 === i))), hi = [0, 1, 2].map(i => Math.max(...g.pos.filter((_, j) => j % 3 === i)));
    accessors.push({bufferView: push(g.pos, Float32Array, 34962), componentType: 5126, count: g.pos.length / 3, type: 'VEC3', min: lo, max: hi});
    accessors.push({bufferView: push(g.nor, Float32Array, 34962), componentType: 5126, count: g.nor.length / 3, type: 'VEC3'});
    accessors.push({bufferView: push(g.idx, Uint32Array, 34963), componentType: 5125, count: g.idx.length, type: 'SCALAR'});
    const m = mtl[name] ?? {kd: [0.8, 0.8, 0.8], d: 1};
    materials.push({name, pbrMetallicRoughness: {baseColorFactor: [...m.kd, m.d ?? 1], metallicFactor: 0, roughnessFactor: 0.85}});
    primitives.push({attributes: {POSITION: accessors.length - 3, NORMAL: accessors.length - 2}, indices: accessors.length - 1, material: materials.length - 1});
  }
  const bin = Buffer.concat(chunks);
  const gltf = {asset: {version: '2.0', generator: 'iron-oath slice obj2glb'}, scene: 0, scenes: [{nodes: [0]}], nodes: [{mesh: 0}], meshes: [{primitives}], materials, accessors, bufferViews: views, buffers: [{byteLength: bin.length}]};
  let json = Buffer.from(JSON.stringify(gltf)); if (json.length % 4) json = Buffer.concat([json, Buffer.alloc(4 - json.length % 4, 0x20)]);
  const h = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
  h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + json.length + bin.length, 8);
  jh.writeUInt32LE(json.length, 0); jh.writeUInt32LE(0x4e4f534a, 4); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, jh, json, bh, bin]);
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const [src, out, ...names] = process.argv.slice(2); if (!src || !out) { console.error('usage: obj2glb.mjs <srcDir> <outDir> [names…]'); process.exit(2); }
  mkdirSync(out, {recursive: true});
  for (const n of names.length ? names : readdirSync(src).filter(f => f.endsWith('.obj')).map(f => f.slice(0, -4))) {
    const mtlPath = join(src, n + '.mtl'), glb = objToGlb(readFileSync(join(src, n + '.obj'), 'utf8'), existsSync(mtlPath) ? parseMtl(readFileSync(mtlPath, 'utf8')) : {});
    const file = n.toLowerCase().replace(/_/g, '-') + '.glb'; writeFileSync(join(out, file), glb); console.log(file, glb.length);
  }
}
