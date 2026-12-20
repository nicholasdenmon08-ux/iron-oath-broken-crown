#!/usr/bin/env node
// Summarise a V8 .heapsnapshot: self size by node type and constructor (top N), plus ArrayBuffer/typed-array totals.
//   node scripts/heap-summary.mjs snap.heapsnapshot [--top 25]
import {readFileSync} from 'node:fs';
const f = process.argv[2], top = Number(process.argv[process.argv.indexOf('--top') + 1]) || 25;
const s = JSON.parse(readFileSync(f, 'utf8')), meta = s.snapshot.meta, NF = meta.node_fields.length;
const iType = meta.node_fields.indexOf('type'), iName = meta.node_fields.indexOf('name'), iSize = meta.node_fields.indexOf('self_size');
const types = meta.node_types[iType], nodes = s.nodes, strings = s.strings, by = new Map(); let total = 0;
for (let i = 0; i < nodes.length; i += NF) {
  const t = types[nodes[i + iType]], size = nodes[i + iSize]; total += size;
  const name = t === 'object' || t === 'native' || t === 'closure' ? strings[nodes[i + iName]].slice(0, 60) : '(' + t + ')';
  const k = t + ' ' + name, e = by.get(k) ?? {k, n: 0, mb: 0}; e.n++; e.mb += size / 1048576; by.set(k, e);
}
const rows = [...by.values()].sort((a, b) => b.mb - a.mb).slice(0, top);
console.log('total self size', (total / 1048576).toFixed(1), 'MB in', nodes.length / NF, 'nodes');
for (const r of rows) console.log(r.mb.toFixed(2).padStart(8), 'MB', String(r.n).padStart(8), ' ', r.k);
