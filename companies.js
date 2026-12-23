// Companies that remember (Sprint 141, phases 3 and 7). The men of one arm who fight under the same commander become a company: they
// earn a name with their first victory, hold together better the more they have been through, and keep the list of their battles.
//  - cohesion (0-100) grows in battle and falls with losses. New recruits dilute it: only the men who were there carry it.
//  - its one effect is steadiness: losses shake a proven company up to a quarter less (tactical/engine.js).
//  - a company wiped out is not replaced. Its record stays with its commander; later men of that arm start their own.
// No men are counted here twice: the army is a.army, and this only remembers how many of them are veterans.
import {restore} from './army.js';

export const COMPANY = Object.freeze({least: 10, won: 12, held: 6, lost: 4, losses: 40, honours: 12, fallenKept: 6}); // provisional balance
const NAMES = {levy: 'Levy', spear: 'Spears', sword: 'Swords', archer: 'Bows', crossbow: 'Crossbows', lightCavalry: 'Riders', heavyCavalry: 'Lances', guard: 'Guard', engineer: 'Engineers', mercenary: 'Free Company'};
const clamp = n => Math.max(0, Math.min(100, n));
export function companyOf(a, kind, count = a?.army?.[kind] ?? 0) { const c = a?.companies?.[kind]; return c && count > 0 ? {name: c.name, cohesion: Math.round(c.cohesion * Math.min(1, c.men / count)), battles: c.fought} : null; }
// One arm's part in a settled battle. result: 'victory', 'defeat' or 'undecided'.
export function companyFought(w, a, kind, {battle, title, placeName, initial, survivors, result}) {
  if (!(initial >= COMPANY.least)) return null; const all = a.companies ??= {}, c = all[kind] ??= {name: null, founded: w.day, men: 0, cohesion: 0, fought: 0, honours: []}; if (c.honours.some(h => h.battle === battle)) return c;
  const before = c.cohesion * Math.min(1, c.men / initial), gone = (initial - survivors) / initial;
  c.cohesion = Math.round(clamp(before + (result === 'victory' ? COMPANY.won : result === 'defeat' ? COMPANY.lost : COMPANY.held) - COMPANY.losses * gone)); c.men = survivors; c.fought++;
  if (!c.name && result === 'victory' && placeName) c.name = 'The ' + placeName + ' ' + (NAMES[kind] ?? 'Company');
  c.honours.push({battle, day: w.day, title, result, men: initial, lost: initial - survivors}); if (c.honours.length > COMPANY.honours) c.honours.splice(1, 1); // the first battle is never forgotten
  if (survivors > 0) return c;
  delete all[kind]; if (c.name) { (a.fallenCompanies ??= []).push({name: c.name, kind, founded: c.founded, ended: w.day, last: title, fought: c.fought}); if (a.fallenCompanies.length > COMPANY.fallenKept) a.fallenCompanies.shift(); }
  return null;
}
// Men who come back from captivity are the same men: they rejoin their company as veterans, not as recruits. A company that was
// destroyed stays destroyed.
export function rejoin(a, units) {
  restore(a, units);
  for (const [kind, n] of Object.entries(units ?? {})) { const c = a.companies?.[kind]; if (c && n > 0) c.men = Math.min(a.army[kind], c.men + n); }
}
export const companiesView = a => ({standing: Object.entries(a?.companies ?? {}).filter(([k]) => a.army?.[k] > 0).map(([kind, c]) => ({kind, ...companyOf(a, kind), men: a.army[kind], veterans: Math.min(c.men, a.army[kind]), founded: c.founded, honours: c.honours.slice(-6).reverse().map(({title, day, result, lost}) => ({title, day, result, lost}))})), fallen: (a?.fallenCompanies ?? []).slice().reverse()});
