// Scans the server code for literal gold amounts: debits, credits, named prices, fees, wages and price tables.
// Used by scripts/economic-catalogue.mjs and tests/economic-catalogue.test.js so the catalogue cannot drift:
// a new literal price in code produces a new site key, and the test fails until the catalogue describes it.
import {readFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// Browser-only files render prices but never change them.
const CLIENT = /(^|-)(ui|client|view|shell|painter|town|layout|art|kit|map|cache|live|terrain|sight|season|layers?-?net|network-layers|presentation|paperdoll|cinematic|soundtrack|sw|icon)\b|^(nav-shell|ui-kit|iso-|atlas-|settlement-(client|map|view|art|interiors)|inspect-|gear-view|travel-view|wardrobe-ui|library-ui|military-ui|tactical-ui|travel-ui|cinematic-|location-art|regional-styles|regional-architecture|asset-manifest|baked-kit|catalog\.js$)/;
export function serverFiles() {
  return readdirSync(ROOT).filter(f => f.endsWith('.js') && !f.endsWith('.test.js') && !CLIENT.test(f.replace(/\.js$/, ''))).sort();
}
const PATTERNS = [
  ['debit', /\.gold\s*-=\s*(\d+)\b/g],
  ['credit', /\.(?:gold|treasury)\s*\+=\s*(\d+)\b/g],
  ['threshold', /\.gold\s*(?:<|>=|>)\s*(\d+)\b/g],
  ['transfer', /(?:transferGold|moveGold)\(\s*w\s*,[^;]*?,\s*(\d+)\s*,\s*['`"]([^'`"]*)['`"]/g],
  ['named', /\b(cost|fee|price|prize|reward|toll|charge|wage|pay|upkeep|rent|tithe|dues|bounty|stipend)\s*[:=]\s*(\d+)\b/gi],
  ['table', /\b(?:const|let)\s+(\w*(?:[Pp]rices?|[Cc]osts?|[Ff]ees|[Rr]ates|[Ww]ages|[Tt]ypes|[Cc]atalog)\w*)\s*=\s*([{[][^;]{0,600}?[}\]])\s*[;,\n]/g],
];
function contextAt(src, at) {
  const before = src.slice(Math.max(0, at - 1500), at);
  const c = [...before.matchAll(/case\s+'([\w-]+)'/g)].at(-1), f = [...src.slice(0, at).matchAll(/(?:export\s+)?function\s+(\w+)/g)].at(-1);
  return c && before.lastIndexOf(c[0]) > before.lastIndexOf('function ') ? f?.[1] + ':' + c[1] : f?.[1] ?? 'module';
}
export function scanSites(files = serverFiles()) {
  const sites = {};
  for (const file of files) {
    const src = readFileSync(join(ROOT, file), 'utf8');
    if (!/gold|treasury|price|cost/.test(src)) continue;
    for (const [kind, re] of PATTERNS) for (const m of src.matchAll(re)) {
      let literal, label;
      if (kind === 'transfer') [literal, label] = [m[1], m[2]];
      else if (kind === 'named') [literal, label] = [m[2], m[1].toLowerCase()];
      else if (kind === 'table') { if (!/\d/.test(m[2]) || !/\b(gold|price|cost|fee|wage|prize|\d+\s*[,\]}])/.test(m[2])) continue; [literal, label] = [m[2].match(/\d+(\.\d+)?/g).join(','), m[1]]; }
      else [literal, label] = [m[1], ''];
      if (kind !== 'table' && Number(literal) === 0) continue;
      const key = [file, kind, contextAt(src, m.index), label, literal].join('|');
      const s = sites[key] ??= {file, kind, context: contextAt(src, m.index), label, literal, count: 0, sample: src.slice(Math.max(0, m.index - 60), m.index + m[0].length + 40).replace(/\s+/g, ' ')};
      s.count++;
    }
  }
  return sites;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = scanSites(); const by = {};
  for (const x of Object.values(s)) by[x.file] = (by[x.file] ?? 0) + 1;
  console.log(Object.keys(s).length, 'sites'); console.log(by);
  if (process.argv[2] === '--list') for (const k of Object.keys(s)) console.log(k);
}
