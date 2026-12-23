// Two older trust records share one reading. relationships[id].trust is a regard from 0 to 100 where 50 is neutral.
// a.trust[id] is a signed score that systems build up from 0 (0 is neutral), though some canon ties are written on the 0-100
// scale. Averaging a new score of 4 with regard made a friendly visit look like deep distrust. So a score that starts from
// nothing remembers the regard it started from (a.trustBase), and only the social reading adds it back. Every rule that
// reads a.trust directly (alliances, marriage, asylum) keeps its own scale and thresholds.
const clamp = n => Math.max(0, Math.min(100, n));
export function startTrust(a, id) {
  if (Number.isFinite(a.trust?.[id])) return a.trust[id];
  (a.trustBase ??= {})[id] = Number.isFinite(a.relationships?.[id]?.trust) ? a.relationships[id].trust : 50;
  return 0;
}
export const setTrust = (a, id, value) => { if (!a.trust || typeof a.trust !== 'object') a.trust = {}; a.trust[id] = value; if (a.trustBase) delete a.trustBase[id]; };
const score = (a, id) => Number.isFinite(a?.trust?.[id]) ? clamp(a.trust[id] + (a.trustBase?.[id] ?? 0)) : undefined;
export function trustReadings(a, id) { return [a?.relationships?.[id]?.trust, score(a, id), a?.travelContacts?.[id]?.trust].filter(Number.isFinite); }
export function socialTrust(a, id) { const v = trustReadings(a, id); return v.length ? clamp(v.reduce((s, n) => s + n, 0) / v.length) : 50; }
