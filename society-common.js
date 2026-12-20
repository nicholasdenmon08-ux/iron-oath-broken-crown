// Shared helpers for the renderer-independent Phase III society systems
// (employment, mentorship, relationships, correspondence, materials).
// Everything lives under w.society, created lazily and idempotently so existing saves migrate
// without data loss: no existing field is renamed, moved or deleted.
import {transferGold} from './integration.js';
import {socialTrust} from './social-memory.js';

export const SOCIETY_SCHEMA_VERSION = 1;

export function society(w) {
  const s = w.society ??= {};
  s.version ??= SOCIETY_SCHEMA_VERSION;
  s.employment ??= {contracts: {}, serial: 0, lastDay: -1, lastHiring: -1};
  s.mentorship ??= {bonds: {}, serial: 0, lastDay: -1, taught: {}};
  s.relationships ??= {requests: {}, serial: 0, lastDay: -1, gifts: {}};
  s.correspondence ??= {letters: {}, serial: 0, lastDay: -1, sent: {}};
  s.materials ??= {enabled: false, version: 1, stock: {}, lastDay: -1};
  s.ledger ??= [];
  return s;
}

// A refusal carries a stable machine code (for UI explanations) and a readable reason.
export class Refusal extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
export const refuse = (code, message) => { throw new Refusal(code, message); };

// Sir Rowan, a canonical authority, carries no recorded age and is an adult (the same convention as
// library.js, knowledge.js and institutions.js), so his agent can write letters and keep ordinary bonds.
const canonicalAdult = a => a.id === 'rowan' && a.kind === 'authority' && a.age == null;
export const isMinor = (w, a) => !a || !(a.age >= 18 || canonicalAdult(a)) || a.provisionalAge === true ||
  ['minor', 'unknown'].includes(w.accounts?.[a.accountId]?.ageBand);
export const isCaptive = (w, id) => !!w.warLedger?.captives?.[id];
export const isPlayer = a => !!a && (a.kind === 'player' || !!a.accountId);
export const isAutonomousNpc = a => !!a && a.kind === 'npc' && a.id !== 'rowan' && !a.accountId;

export function adultActor(w, id, label = 'character') {
  const a = w.actors?.[id];
  if (!a?.alive) refuse('unavailable', `That ${label} is not available`);
  if (isMinor(w, a)) refuse('minor', 'Minors cannot take part in adult arrangements');
  if (isCaptive(w, id)) refuse('captive', `That ${label} is held captive`);
  return a;
}

// Kinship used for minor-safe correspondence and gifts: parents, children, siblings, spouse, guardian.
export function kin(w, a, b) {
  if (!a || !b || a.id === b.id) return false;
  if (a.spouse === b.id || b.spouse === a.id) return true;
  if (a.parentIds?.includes(b.id) || b.parentIds?.includes(a.id)) return true;
  if ((a.parentIds ?? []).some(p => b.parentIds?.includes(p))) return true;
  const guardians = Object.values(w.protectedHeirs ?? {});
  return guardians.some(h => (h.heir === a.id && [h.guardian, h.parent].includes(b.id)) || (h.heir === b.id && [h.guardian, h.parent].includes(a.id)));
}

// Trust uses the existing stores read by socialTrust (relationships / trust / travelContacts);
// no new trust store is introduced.
export function adjustTrust(w, from, to, delta) {
  const a = w.actors[from];
  if (!a || from === to) return;
  const next = Math.max(0, Math.min(100, socialTrust(a, to) + delta));
  a.relationships ??= {};
  (a.relationships[to] ??= {}).trust = next;
  if (!a.trust || typeof a.trust !== 'object') a.trust = {};
  a.trust[to] = next;
  if (a.travelContacts?.[to]) a.travelContacts[to].trust = next;
  return next;
}

// Gold movement. Actors and regions go through integration.transferGold (its ledger is audited);
// institution treasuries are debited/credited directly and logged here. Money is never created.
function account(w, ref) {
  if (ref.startsWith('institution:')) {
    const i = w.institutions?.records?.[ref.slice(12)];
    return i && Number.isFinite(i.treasury) ? [i, 'treasury'] : null;
  }
  if (ref.startsWith('actor:')) { const a = w.actors[ref.slice(6)]; return a && Number.isFinite(a.gold) ? [a, 'gold'] : null; }
  if (ref.startsWith('region:')) { const r = w.regions[ref.slice(7)]; return r && Number.isFinite(r.treasury) ? [r, 'treasury'] : null; }
  return null;
}
export function balance(w, ref) { const x = account(w, ref); return x ? x[0][x[1]] : 0; }
export function moveGold(w, from, to, amount, reason) {
  if (!Number.isSafeInteger(amount) || amount <= 0 || from === to) throw Error('invalid transfer');
  if (!from.startsWith('institution:') && !to.startsWith('institution:')) { transferGold(w, from, to, amount, reason); }
  else {
    const a = account(w, from), b = account(w, to);
    if (!a || !b || a[0][a[1]] < amount) throw Error('insufficient funds');
    a[0][a[1]] -= amount; b[0][b[1]] += amount;
  }
  const l = society(w).ledger; l.push({day: w.day, from, to, amount, reason});
  if (l.length > 2000) l.splice(0, l.length - 2000);
}

export function regionIndex(w, filter) {
  const by = {};
  for (const a of Object.values(w.actors)) if (filter(a)) (by[a.regionId] ??= []).push(a);
  return by;
}
