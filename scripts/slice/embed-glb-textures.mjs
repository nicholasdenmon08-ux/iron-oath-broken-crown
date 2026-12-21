#!/usr/bin/env node
// Vertical slice (lane #27): make a GLB self-contained by embedding every external image it references (the Kenney
// Castle Kit's GLBs share one Textures/colormap.png). Geometry, materials and nodes are untouched; only the image
// bytes move into the binary chunk. The model3d gate requires self-contained files.
//   node scripts/slice/embed-glb-textures.mjs <srcDir> <outDir> [names…]
import {readFileSync, writeFileSync, mkdirSync, readdirSync} from 'node:fs';
import {join, dirname, resolve} from 'node:path';

export function embedImages(glb, readImage) {
  if (glb.readUInt32LE(0) !== 0x46546c67 || glb.readUInt32LE(4) !== 2) throw Error('not a glTF 2.0 binary');
  const jl = glb.readUInt32LE(12), g = JSON.parse(glb.subarray(20, 20 + jl).toString('utf8'));
  const binLen = 20 + jl + 8 <= glb.length ? glb.readUInt32LE(20 + jl) : 0;
  let bin = glb.subarray(20 + jl + 8, 20 + jl + 8 + binLen);
  const pad4 = b => b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - b.length % 4)]) : b;
  for (const img of g.images ?? []) {
    if (img.uri == null) continue;
    if (/^data:|^[a-z]+:\/\//i.test(img.uri)) throw Error('refusing a data or remote URI: ' + img.uri.slice(0, 40));
    const data = readImage(decodeURIComponent(img.uri)), offset = (bin = pad4(bin)).length;
    bin = Buffer.concat([bin, data]);
    g.bufferViews.push({buffer: 0, byteOffset: offset, byteLength: data.length});
    img.bufferView = g.bufferViews.length - 1; img.mimeType = data[0] === 0x89 ? 'image/png' : 'image/jpeg'; delete img.uri;
  }
  bin = pad4(bin); g.buffers[0].byteLength = bin.length; delete g.buffers[0].uri;
  let json = Buffer.from(JSON.stringify(g)); if (json.length % 4) json = Buffer.concat([json, Buffer.alloc(4 - json.length % 4, 0x20)]);
  const head = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
  jh.writeUInt32LE(json.length, 0); jh.writeUInt32LE(0x4e4f534a, 4); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, jh, json, bh, bin]);
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const [src, out, ...names] = process.argv.slice(2); if (!src || !out) { console.error('usage: embed-glb-textures.mjs <srcDir> <outDir> [names…]'); process.exit(2); }
  mkdirSync(out, {recursive: true});
  for (const f of names.length ? names.map(n => n.endsWith('.glb') ? n : n + '.glb') : readdirSync(src).filter(f => f.endsWith('.glb'))) {
    const p = join(src, f), root = resolve(dirname(p));
    const outBuf = embedImages(readFileSync(p), uri => { const q = resolve(root, uri); if (!q.startsWith(root + '/')) throw Error('image outside the kit: ' + uri); return readFileSync(q); });
    writeFileSync(join(out, f), outBuf); console.log(f, outBuf.length);
  }
}
