// Economic archetypes used by the catalogue, the purchasing-power model and the economic audit.
// Read-only: it classifies actors from state that already exists, so the same code runs on old saves.
//
//  ruler                — holds a region (region.owner) or a crown
//  noble                — rank 3 or more, or owns land worked by others (two or more estates)
//  merchant             — active merchant profession, or owns an active enterprise
//  skilled professional — any other active profession practised past apprentice level (level 1+ or 100+ xp)
//  ordinary worker      — every other adult, including novices in a trade
export const ARCHETYPES = ['worker', 'professional', 'merchant', 'noble', 'ruler'];
export const ARCHETYPE_LABELS = {worker: 'ordinary worker', professional: 'skilled professional', merchant: 'merchant', noble: 'noble', ruler: 'ruler'};

export function archetypeIndex(w) {
  const rulers = new Set(Object.values(w.regions ?? {}).map(r => r.owner).filter(Boolean));
  const owners = new Set(Object.values(w.enterprises?.records ?? {}).filter(e => e.status === 'active').map(e => e.owner));
  const estates = {};
  for (const r of Object.values(w.estates?.records ?? {})) estates[r.owner] = (estates[r.owner] ?? 0) + 1;
  return a => {
    if (rulers.has(a.id)) return 'ruler';
    if ((a.rank ?? 0) >= 3 || (estates[a.id] ?? 0) >= 2) return 'noble';
    if (a.professions?.merchant?.active || owners.has(a.id)) return 'merchant';
    if (Object.values(a.professions ?? {}).some(p => p?.active && ((p.level ?? 0) >= 1 || (p.xp ?? 0) >= 100))) return 'professional';
    return 'worker';
  };
}
