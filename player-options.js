// Server-computed eligibility for player journeys (v0.40). The client cannot see kinship, marital status
// or claim bases, so refused controls looked broken. These lists use the same rules the actions enforce,
// reveal nothing beyond the local-contacts list, and always exclude concealed heirs.
import {eligibleCourtship} from './courtship.js';
import {claimBasis} from './succession.js';
import {hiddenHeirs} from './heir-privacy.js';

const courting = a => a.romance?.courtshipEnabled ?? a.kind === 'npc';
const adult = a => a?.alive && a.age >= 18 && !a.provisionalAge;

export function playerOptions(w, id, {limit = 20} = {}) {
  const a = w.actors[id];
  if (!adult(a)) return {adult: false, courtship: {enabled: false, partners: []}, claims: [], regency: [], rivals: [], vassals: []};
  const hidden = hiddenHeirs(w, id);
  const local = Object.values(w.actors).filter(t => t.id !== id && adult(t) && t.regionId === a.regionId && ['npc', 'player'].includes(t.kind) && !hidden.has(t.id));
  const partners = a.spouse ? [] : local.filter(t => courting(t) && eligibleCourtship(w, a, t))
    .sort((x, y) => x.name.localeCompare(y.name)).slice(0, limit).map(t => ({id: t.id, name: t.name, age: t.age, trust: t.trust?.[id] ?? 0}));
  const claims = Object.values(w.regions).filter(r => r.owner && r.owner !== id && claimBasis(w, id, r)).map(r => ({id: r.id, name: r.name}));
  const regency = Object.values(w.estates?.records ?? {}).filter(p => {
    const child = w.actors[p?.owner];
    return child?.alive && child.age < 18 && child.parentIds?.includes(id) && p.regent !== id;
  }).map(p => ({id: p.id, kind: p.kind, place: p.place ?? p.location ?? null}));
  const mine = Object.entries(a.professions ?? {}).filter(([, v]) => v?.active).map(([k]) => k);
  const rivals = mine.length ? local.filter(t => mine.some(p => t.professions?.[p]?.active)).slice(0, limit)
    .map(t => ({id: t.id, name: t.name, professions: mine.filter(p => t.professions?.[p]?.active)})) : [];
  const vassals = w.regions[a.regionId]?.owner === id ? local.filter(t => w.fealty?.[t.id]?.lord === id).slice(0, limit).map(t => ({id: t.id, name: t.name})) : [];
  return {adult: true, courtship: {enabled: courting(a), married: !!a.spouse, partners}, claims, regency, rivals, vassals};
}
