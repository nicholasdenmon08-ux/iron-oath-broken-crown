// Unified apprenticeship read model.
//
// Three systems store "X is apprenticed to / trained by Y in profession Z", each in its own place:
//   advancement  w.advancement.apprentices[student] = {mentor, profession, status:'pending'|'active'}
//   institution  w.institutions.records[id].apprentices[student] = {profession, due}   (a paid 28-day course)
//   mentorship   w.society.mentorship.bonds[id] = {mentor, student, profession, status, ...}  (live: proposed|active)
// None of those stores is moved, renamed or rewritten. This module derives one list from all three and is the
// single authority for the two cross-system questions every system asks before creating an apprenticeship:
//   - conflict: a student holds at most ONE live apprenticeship per profession, whichever system it lives in;
//   - mentor load: a mentor's live mentorship bonds plus advancement apprentices (any profession), compared
//     with mentorCapacity (1 + mastery/40, at most 3). Institution courses have no personal mentor.
// Old saves contain no cross-system conflicts unless the systems disagreed in the past; such genuine conflicts
// are resolved deterministically by reconcileApprenticeships (see the precedence below) and logged.
//
// The module imports no system module (advancement, institutions and mentorship import it), so there is no
// import cycle. Performance: building the index is O(number of apprenticeships), never O(actors). Loops that
// check many people (weekly NPC mentoring, the 28-day institution recruitment pass) run inside
// withApprenticeshipIndex, which builds the index once and keeps it exact through note/forget calls.
import {society} from './society-common.js';
import {displayName} from './npc-identity.js';

const LIVE_BOND = new Set(['proposed', 'active']);
export const KIND_ORDER = Object.freeze({institution: 0, advancement: 1, mentorship: 2});

const mastery = (a, p) => Math.max(0, Math.min(100, Math.floor((a?.professions?.[p]?.xp ?? 0) / 2)));
export const mentorCapacity = (a, p) => Math.min(3, 1 + Math.floor(mastery(a, p) / 40));

const advancementEntry = (student, q) => ({kind: 'advancement', key: student, student, mentor: q.mentor ?? null, institution: null,
  profession: q.profession, status: q.status === 'active' ? 'active' : 'pending', since: null});
const institutionEntry = (i, student, t) => ({kind: 'institution', key: i.id + ':' + student, student, mentor: null, institution: i.id,
  profession: t.profession, status: 'active', since: Number.isFinite(t.due) ? t.due - 28 : null});
const mentorshipEntry = b => ({kind: 'mentorship', key: b.id, student: b.student, mentor: b.mentor, institution: null,
  profession: b.profession, status: b.status === 'active' ? 'active' : 'pending', since: b.started ?? b.day ?? null});
export const entryId = e => e.kind + ':' + e.key;

// Every live apprenticeship, in a stable order (kind, then key). Read-only: never creates stores.
export function apprenticeships(w) {
  const out = [];
  for (const i of Object.values(w.institutions?.records ?? {}))
    for (const [student, t] of Object.entries(i?.apprentices ?? {})) if (t?.profession) out.push(institutionEntry(i, student, t));
  for (const [student, q] of Object.entries(w.advancement?.apprentices ?? {})) if (q?.profession) out.push(advancementEntry(student, q));
  for (const b of Object.values(w.society?.mentorship?.bonds ?? {})) if (b && LIVE_BOND.has(b.status)) out.push(mentorshipEntry(b));
  return out;
}

function emptyIndex() { return {entries: new Map(), byStudent: new Map(), load: new Map()}; }
const countsForLoad = e => e.mentor && (e.kind === 'advancement' || e.kind === 'mentorship');
function add(ix, e) {
  const id = entryId(e);
  if (ix.entries.has(id)) remove(ix, id);
  ix.entries.set(id, e);
  let list = ix.byStudent.get(e.student);
  if (!list) ix.byStudent.set(e.student, list = []);
  list.push(e);
  if (countsForLoad(e)) ix.load.set(e.mentor, (ix.load.get(e.mentor) ?? 0) + 1);
}
function remove(ix, id) {
  const e = ix.entries.get(id);
  if (!e) return;
  ix.entries.delete(id);
  const list = ix.byStudent.get(e.student), at = list?.indexOf(e) ?? -1;
  if (at >= 0) list.splice(at, 1);
  if (list && !list.length) ix.byStudent.delete(e.student);
  if (countsForLoad(e)) ix.load.set(e.mentor, Math.max(0, (ix.load.get(e.mentor) ?? 0) - 1));
}
export function buildApprenticeshipIndex(w) { const ix = emptyIndex(); for (const e of apprenticeships(w)) add(ix, e); return ix; }

const scoped = new WeakMap();
// Use the scoped index when a batch is open, otherwise build a fresh one (cheap: proportional to apprenticeships).
export function apprenticeshipIndex(w) { return scoped.get(w) ?? buildApprenticeshipIndex(w); }
export function withApprenticeshipIndex(w, fn) {
  if (scoped.has(w)) return fn(scoped.get(w));
  scoped.set(w, buildApprenticeshipIndex(w));
  try { return fn(scoped.get(w)); } finally { scoped.delete(w); }
}
// Systems call these right after they create or end an apprenticeship so an open batch stays exact.
export function noteApprenticeship(w, kind, ...args) {
  const ix = scoped.get(w);
  if (!ix) return;
  if (kind === 'advancement') add(ix, advancementEntry(args[0], args[1]));
  else if (kind === 'institution') add(ix, institutionEntry(args[0], args[1], args[2]));
  else if (kind === 'mentorship') { if (LIVE_BOND.has(args[0].status)) add(ix, mentorshipEntry(args[0])); else remove(ix, 'mentorship:' + args[0].id); }
}
export function forgetApprenticeship(w, kind, key) { const ix = scoped.get(w); if (ix) remove(ix, kind + ':' + key); }

// The live apprenticeship that `student` already holds in `profession` (other than `except`, an entryId), or null.
export function apprenticeshipConflict(w, student, profession, except = null) {
  for (const e of apprenticeshipIndex(w).byStudent.get(student) ?? []) if (e.profession === profession && entryId(e) !== except) return e;
  return null;
}
export function mentorLoad(w, mentorId) { return apprenticeshipIndex(w).load.get(mentorId) ?? 0; }
export function mentorHasRoom(w, mentor, profession) { return !!mentor && mentorLoad(w, mentor.id) < mentorCapacity(mentor, profession); }

// Deterministic precedence when one student holds two live apprenticeships in the same profession:
// active before pending/proposed; then institution (a paid course) before advancement before mentorship;
// then the earliest start; then the key. The others are closed without touching anything else:
//   advancement -> entry removed, chronicle event 'apprenticeship superseded'
//   institution -> course withdrawn, the 5-gold fee returned from the institution treasury when it can pay
//   mentorship  -> bond status 'superseded' (closed day recorded; normal 180-day cleanup applies)
// Every resolution is logged in w.society.apprenticeshipConflicts (created only when a conflict exists).
const rank = e => [e.status === 'active' ? 0 : 1, KIND_ORDER[e.kind], e.since ?? Infinity, e.key];
function precedes(a, b) {
  const x = rank(a), y = rank(b);
  for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return k === 3 ? String(x[k]) < String(y[k]) : x[k] < y[k];
  return false;
}
export const INSTITUTION_TRAINING_FEE = 5;
const isPlayer = (w, id) => { const a = id ? w.actors?.[id] : null; return !!(a && (a.accountId || a.kind === 'player')); };
export function reconcileApprenticeships(w) {
  const ix = buildApprenticeshipIndex(w), resolved = [];
  for (const [student, list] of ix.byStudent) {
    if (list.length < 2) continue;
    const byProfession = new Map();
    for (const e of list) { const g = byProfession.get(e.profession); if (g) g.push(e); else byProfession.set(e.profession, [e]); }
    for (const [profession, group] of byProfession) {
      if (group.length < 2) continue;
      const keep = group.reduce((best, e) => precedes(e, best) ? e : best);
      // Arrangements a player is part of are never closed automatically (existing saves are preserved): they are
      // logged once as awaiting a decision. Pure NPC simulation state is resolved deterministically.
      if (group.some(e => isPlayer(w, e.student) || isPlayer(w, e.mentor))) {
        const s = society(w), seen = s.apprenticeshipPending ??= {}, id = student + '|' + profession;
        if (!seen[id]) { seen[id] = {day: w.day, student, profession, arrangements: group.map(entryId), suggestedKeep: entryId(keep)}; resolved.push({...seen[id], pending: true}); }
        continue;
      }
      for (const e of group) if (e !== keep) { close(w, e); resolved.push({day: w.day, student, profession, kept: entryId(keep), closed: entryId(e)}); }
    }
  }
  if (resolved.some(r => !r.pending)) {
    const log = society(w).apprenticeshipConflicts ??= [];
    log.push(...resolved.filter(r => !r.pending));
    if (log.length > 500) log.splice(0, log.length - 500);
  }
  return resolved;
}
function close(w, e) {
  if (e.kind === 'advancement') {
    delete w.advancement.apprentices[e.student];
    const h = (w.advancement.chronicles ??= {})[e.student] ??= [];
    h.push({day: w.day, event: 'apprenticeship superseded', profession: e.profession});
    if (h.length > 200) h.shift();
  } else if (e.kind === 'institution') {
    const i = w.institutions.records[e.institution], a = w.actors?.[e.student];
    delete i.apprentices[e.student];
    let refunded = 0;
    if (a && Number.isFinite(a.gold) && Number.isFinite(i.treasury) && i.treasury >= INSTITUTION_TRAINING_FEE) {
      i.treasury -= INSTITUTION_TRAINING_FEE; a.gold += INSTITUTION_TRAINING_FEE; refunded = INSTITUTION_TRAINING_FEE;
    }
    if (Array.isArray(i.history)) { i.history.push({day: w.day, event: 'training withdrawn', actor: e.student, profession: e.profession, refunded}); if (i.history.length > 500) i.history.shift(); }
  } else {
    const b = w.society.mentorship.bonds[e.key];
    b.status = 'superseded'; b.closed = w.day;
  }
}

// Everything a person is involved in, from all three systems (names resolved for display).
export function apprenticeshipView(w, id) {
  const name = x => displayName(w, w.actors?.[x]) ?? null;
  const show = e => ({...e, studentName: name(e.student), mentorName: e.mentor ? name(e.mentor) : null,
    institutionName: e.institution ? w.institutions?.records?.[e.institution]?.name ?? null : null});
  const all = apprenticeships(w);
  return {asStudent: all.filter(e => e.student === id).map(show), asMentor: all.filter(e => e.mentor === id).map(show)};
}
