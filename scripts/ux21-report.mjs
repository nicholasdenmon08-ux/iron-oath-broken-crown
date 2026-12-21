#!/usr/bin/env node
// Summarises functional-ux-audit.mjs reports into the count tables of docs/functional-ux-audit-21.md.
//   node scripts/ux21-report.mjs before.json after.json [label]
import {readFileSync} from 'node:fs';

const CLASSES = ['works', 'dead', 'silent', 'fake', 'swallowed', 'unavailable', 'deadend', 'disabled-reason', 'disabled-silent', 'not-pressed'];
const AREAS = ['travel', 'settlement', 'household', 'market', 'social', 'military'];
const load = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const [bf, af] = process.argv.slice(2).map(load);
const generic = r => r.cls === 'works' && /— done\.?\s*×?$/.test(r.text ?? '');

function table(rep, title) {
  if (!rep) return `_${title}: no report_\n`;
  const rows = rep.rows.filter(r => AREAS.includes(r.area));
  const head = '| area | ' + CLASSES.join(' | ') + ' | of which generic "— done." | bare text buttons |';
  const line = '|' + ' --- |'.repeat(CLASSES.length + 3);
  const out = [head, line];
  for (const a of [...AREAS, 'total']) {
    const rs = a === 'total' ? rows : rows.filter(r => r.area === a);
    out.push('| ' + a + ' | ' + CLASSES.map(c => rs.filter(r => r.cls === c).length).join(' | ') + ' | ' + rs.filter(generic).length + ' | ' + rs.filter(r => r.bare).length + ' |');
  }
  const noBack = rep.pages.filter(p => AREAS.includes(p.area) && !p.back).map(p => p.page);
  return `**${title}** (${rep.viewport.join('×')}; ${rep.pages.filter(p => AREAS.includes(p.area)).length} pages)\n\n${out.join('\n')}\n\nPages without a Back control: ${noBack.join(', ') || 'none'}\n`;
}
function failures(rep) {
  if (!rep) return '';
  return rep.rows.filter(r => AREAS.includes(r.area) && ['dead', 'silent', 'fake', 'swallowed', 'unavailable', 'deadend', 'disabled-silent'].includes(r.cls) || generic(r))
    .map(r => `| ${r.area} | ${r.page} | ${r.label.replace(/\|/g, '/')} | ${generic(r) ? 'works (generic)' : r.cls} | ${(r.text ?? r.reason ?? '').replace(/\|/g, '/').replace(/×$/, '').slice(0, 110)} |`).join('\n');
}
console.log(table(bf, process.argv[4] ? process.argv[4] + ' before' : 'before'));
console.log(table(af, process.argv[4] ? process.argv[4] + ' after' : 'after'));
console.log('\n| area | page | control | class | what the player saw |\n| --- | --- | --- | --- | --- |\n' + failures(bf));
console.log('\nAFTER\n\n| area | page | control | class | what the player saw |\n| --- | --- | --- | --- | --- |\n' + failures(af));
