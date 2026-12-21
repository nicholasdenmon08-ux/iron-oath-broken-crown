// Mentorship: a mentor and an apprentice in one profession, skill transferred day by day while
// both are in the same region, gated by mutual trust and a mentor capacity limit, feeding
// profession progression through careerCredit.
//
// Existing apprenticeships (advancement.js apprentices, institutions.js apprentices) stay as they
// are. Cross-system rules come from the unified model in apprenticeship.js: advancement apprentices
// count against mentor capacity, and a student cannot hold two live apprenticeships in one profession
// in any combination of the three systems.
//
// teach(w, mentorId, studentId, field) is the hook for other systems (e.g. a knowledge/manuscript
// module): professions are handled here; other fields are delegated to registered appliers.
import {professions, careerCredit} from './professions.js';
import {socialTrust} from './social-memory.js';
import {draw} from './variation.js';
import {displayName} from './npc-identity.js';
import {society, refuse, Refusal, isMinor, isCaptive, isAutonomousNpc, adjustTrust} from './society-common.js';
import {mentorCapacity, mentorLoad, apprenticeshipConflict, withApprenticeshipIndex, noteApprenticeship, apprenticeshipView} from './apprenticeship.js';
export {mentorCapacity};

export const STUDENT_TRUST = 40, MENTOR_TRUST = 30, MIN_GAP = 10, OFFER_DAYS = 14;
const mastery = (a, p) => Math.max(0, Math.min(100, Math.floor((a?.professions?.[p]?.xp ?? 0) / 2)));

const live = b => ['proposed', 'active'].includes(b.status);
// Live mentorship bonds plus advancement apprentices of this mentor (unified model, indexed).
const load = (w, mentorId) => mentorLoad(w, mentorId);
export function activeBond(w, mentorId, studentId) {
  return Object.values(society(w).mentorship.bonds).find(b => b.status === 'active' && b.mentor === mentorId && b.student === studentId) ?? null;
}

export function mentorshipEligibility(w, mentorId, studentId, p) {
  const reasons = [], add = (code, text) => reasons.push({code, text});
  const m = w.actors[mentorId], st = w.actors[studentId];
  if (!m?.alive || !st?.alive) { add('unavailable', 'That person is not available'); return reasons; }
  if (mentorId === studentId) add('self', 'You cannot mentor yourself');
  if (isMinor(w, m) || isMinor(w, st)) add('minor', 'Mentorships are between adults; children learn through upbringing');
  if (isCaptive(w, mentorId) || isCaptive(w, studentId)) add('captive', 'A captive cannot take part');
  if (!Object.hasOwn(professions, p ?? '')) { add('profession', 'Unknown profession'); return reasons; }
  if (!m.professions?.[p]?.active) add('skill', `${displayName(w, m)} does not practise as a ${p}`);
  if (!st.professions?.[p]?.active) add('skill', `${displayName(w, st)} must take up the ${p} profession first`);
  if (mastery(m, p) < mastery(st, p) + MIN_GAP) add('skill', `${displayName(w, m)} is not sufficiently more experienced than ${displayName(w, st)}`);
  if (m.regionId !== st.regionId) add('distance', 'Mentor and apprentice must live in the same region');
  if (socialTrust(st, mentorId) < STUDENT_TRUST) add('trust', `${displayName(w, st)} does not yet trust ${displayName(w, m)} as a teacher`);
  if (socialTrust(m, studentId) < MENTOR_TRUST) add('trust', `${displayName(w, m)} does not trust ${displayName(w, st)} enough to teach them`);
  if (load(w, mentorId) >= mentorCapacity(m, p)) add('capacity', `${displayName(w, m)} has no room for another apprentice`);
  if (apprenticeshipConflict(w, studentId, p))
    add('duplicate', `${displayName(w, st)} already has a mentor in this profession`);
  return reasons;
}

export function mentorshipAction(w, id, b = {}) {
  const s = society(w).mentorship;
  if (!w.actors[id]?.alive) refuse('unavailable', 'Character unavailable');
  if (b.action === 'request' || b.action === 'offer') {
    const mentor = b.action === 'offer' ? id : b.other, student = b.action === 'offer' ? b.other : id;
    const reasons = mentorshipEligibility(w, mentor, student, b.profession);
    if (reasons.length) throw new Refusal(reasons[0].code, reasons[0].text);
    const k = String(++s.serial);
    s.bonds[k] = {id: k, mentor, student, profession: b.profession, status: 'proposed', proposer: id, day: w.day, expires: w.day + OFFER_DAYS, progress: 0, xpGiven: 0};
    noteApprenticeship(w, 'mentorship', s.bonds[k]);
    return s.bonds[k];
  }
  const bond = s.bonds[b.bond];
  if (!bond) refuse('unknown', 'Unknown mentorship');
  const party = [bond.mentor, bond.student].includes(id), other = id === bond.mentor ? bond.student : bond.mentor;
  if (!party) refuse('authority', 'Not your mentorship');
  if (b.action === 'accept' || b.action === 'decline') {
    if (bond.status !== 'proposed' || id === bond.proposer) refuse('authority', 'Only the person asked may respond');
    if (b.action === 'decline') return end(w, bond, 'declined');
    const reasons = mentorshipEligibility(w, bond.mentor, bond.student, bond.profession).filter(r => !['duplicate', 'capacity'].includes(r.code) || r.code === 'capacity' && load(w, bond.mentor) > mentorCapacity(w.actors[bond.mentor], bond.profession));
    if (reasons.length) throw new Refusal(reasons[0].code, reasons[0].text);
    if (apprenticeshipConflict(w, bond.student, bond.profession, 'mentorship:' + bond.id)) refuse('duplicate', `${displayName(w, w.actors[bond.student])} already has a mentor in this profession`);
    bond.status = 'active'; bond.started = w.day; adjustTrust(w, id, other, 2);
    noteApprenticeship(w, 'mentorship', bond);
    return bond;
  }
  if (b.action === 'end') {
    if (!live(bond)) refuse('authority', 'Mentorship already ended');
    return end(w, bond, bond.status === 'proposed' ? 'withdrawn' : 'ended');
  }
  refuse('action', 'Unknown mentorship action');
}
function end(w, bond, status) { bond.status = status; bond.closed = w.day; noteApprenticeship(w, 'mentorship', bond); return bond; }

// Daily: co-located active bonds accrue progress; each whole point is 1 career xp for the student.
// Rate: 0.25 + mentor mastery/400 per day (about 1.75-3.5 xp a week; an advancement apprenticeship
// gives 2 xp a week). The mentor gains 1 xp per 28 days taught. Trust grows by 1 every 14 days.
export function mentorshipTick(w, secret = w.seed ?? 'iron-oath') {
  const s = society(w).mentorship;
  if (s.lastDay === w.day) return;
  s.lastDay = w.day;
  withApprenticeshipIndex(w, () => mentorshipDay(w, s, secret));
}
function mentorshipDay(w, s, secret) {
  for (const bond of Object.values(s.bonds)) {
    if (!live(bond)) { if (w.day - (bond.closed ?? w.day) > 180) delete s.bonds[bond.id]; continue; }
    const m = w.actors[bond.mentor], st = w.actors[bond.student], p = bond.profession;
    if (!m?.alive || !st?.alive || isMinor(w, m) || isMinor(w, st) || !m.professions?.[p]?.active || !st.professions?.[p]?.active) { end(w, bond, 'ended'); continue; }
    if (bond.status === 'proposed') {
      if (bond.expires < w.day) { end(w, bond, 'expired'); continue; }
      const responder = bond.proposer === bond.mentor ? st : m;
      if (isAutonomousNpc(responder) && w.day > bond.day) {
        const ok = !mentorshipEligibility(w, bond.mentor, bond.student, p).some(r => r.code !== 'duplicate' && !(r.code === 'capacity' && load(w, bond.mentor) <= mentorCapacity(m, p)));
        if (ok && draw(secret, bond.id, 'mentor-accept') < .7) { try { mentorshipAction(w, responder.id, {action: 'accept', bond: bond.id}); } catch { end(w, bond, 'declined'); } }
        else end(w, bond, 'declined');
      }
      continue;
    }
    if (isCaptive(w, m.id) || isCaptive(w, st.id) || m.regionId !== st.regionId || w.travel?.[m.id] || w.travel?.[st.id]) continue;
    bond.days = (bond.days ?? 0) + 1;
    bond.progress += .25 + mastery(m, p) / 400;
    const whole = Math.floor(bond.progress);
    if (whole >= 1) { bond.progress -= whole; careerCredit(st, p, whole); bond.xpGiven += whole; }
    if (bond.days % 28 === 0) careerCredit(m, p, 1);
    if (bond.days % 14 === 0) { adjustTrust(w, st.id, m.id, 1); adjustTrust(w, m.id, st.id, 1); }
    if (mastery(st, p) >= mastery(m, p) - 5) { end(w, bond, 'graduated'); st.mentorshipHonours = [...(st.mentorshipHonours ?? []), {day: w.day, mentor: m.id, profession: p}].slice(-10); }
  }
  if (w.day % 7 === 0) autonomousMentoring(w, secret);
}

// Weekly, bounded: an NPC still learning (mastery < 20) asks a more experienced NPC of the same
// profession in their region (mastery >= 20 and at least MIN_GAP ahead). At most 4 new requests per
// region per week; about 5% of eligible novices look for a mentor in a given week.
function autonomousMentoring(w, secret) {
  const masters = {}, novices = {};
  for (const a of Object.values(w.actors)) {
    if (!isAutonomousNpc(a) || !a.alive || isMinor(w, a) || isCaptive(w, a.id)) continue;
    for (const [p, c] of Object.entries(a.professions ?? {})) {
      if (!c.active) continue;
      const m = mastery(a, p);
      if (m >= 20) (masters[a.regionId + ':' + p] ??= []).push(a);
      if (m < 20 && draw(secret, a.id, w.day, 'seek-mentor') < .05) (novices[a.regionId] ??= []).push([a, p]);
    }
  }
  for (const [region, list] of Object.entries(novices)) {
    let made = 0;
    for (const [a, p] of list) {
      if (made >= 4) break;
      const options = (masters[region + ':' + p] ?? []).filter(m => mastery(m, p) >= mastery(a, p) + MIN_GAP);
      const m = options[Math.floor(draw(secret, a.id, w.day, 'mentor-choice') * options.length)];
      if (!m || mentorshipEligibility(w, m.id, a.id, p).length) continue;
      try { mentorshipAction(w, a.id, {action: 'request', other: m.id, profession: p}); made++; } catch {}
    }
  }
}

// --- teaching hook for other modules -------------------------------------------------------------
const fieldAppliers = new Map();
// A knowledge module registers e.g. registerTeachingField('astronomy', {level:(w,a)=>..., apply:(w,a,amount,meta)=>...}).
export function registerTeachingField(field, applier) {
  if (typeof field !== 'string' || !field || Object.hasOwn(professions, field)) throw Error('invalid teaching field');
  if (typeof applier?.level !== 'function' || typeof applier?.apply !== 'function') throw Error('invalid teaching applier');
  fieldAppliers.set(field, applier);
}
// Teach one lesson in `field` from mentor to student. Requires an active mentorship between them
// (any profession), both adult, free and co-located, once per pair per field per day, and a level
// gap. Returns {ok:true, amount} or {ok:false, code, reason}; never throws for ordinary refusals.
export function teach(w, mentorId, studentId, field) {
  const no = (code, reason) => ({ok: false, code, reason});
  const m = w.actors[mentorId], st = w.actors[studentId];
  if (!m?.alive || !st?.alive || mentorId === studentId) return no('unavailable', 'Teacher or student unavailable');
  if (isMinor(w, m) || isMinor(w, st)) return no('minor', 'Mentorship teaching is between adults');
  if (isCaptive(w, mentorId) || isCaptive(w, studentId)) return no('captive', 'A captive cannot teach or study');
  if (m.regionId !== st.regionId) return no('distance', 'Teacher and student must be together');
  if (!activeBond(w, mentorId, studentId)) return no('relationship', 'Teaching requires an active mentorship');
  const s = society(w).mentorship, k = mentorId + '>' + studentId + ':' + field;
  if (s.taught[k] === w.day) return no('rested', 'A lesson in this field has already been taught today');
  let amount;
  if (Object.hasOwn(professions, field)) {
    if (!m.professions?.[field]?.active) return no('skill', 'The teacher does not practise this profession');
    if (!st.professions?.[field]?.active) return no('skill', 'The student does not practise this profession');
    const gap = mastery(m, field) - mastery(st, field);
    if (gap < MIN_GAP) return no('skill', 'The teacher has nothing more to teach in this field');
    amount = Math.max(1, Math.min(4, Math.floor(gap / 15)));
    careerCredit(st, field, amount);
  } else {
    const f = fieldAppliers.get(field);
    if (!f) return no('field', 'Unknown field of study');
    const gap = Number(f.level(w, m)) - Number(f.level(w, st));
    if (!(gap >= MIN_GAP)) return no('skill', 'The teacher has nothing more to teach in this field');
    amount = Math.max(1, Math.min(4, Math.floor(gap / 15)));
    // An applier may refuse by throwing (e.g. knowledge.js: already taught today by another teacher) and may
    // return the amount it actually applied (knowledge.js applies its own learning curve).
    let applied;
    try { applied = f.apply(w, st, amount, {mentorId, field, day: w.day}); } catch (e) { return no(e.code ?? 'refused', e.message); }
    if (Number.isFinite(applied)) amount = applied;
  }
  s.taught[k] = w.day;
  if (Object.keys(s.taught).length > 5000) for (const [x, d] of Object.entries(s.taught)) if (d < w.day) delete s.taught[x];
  return {ok: true, amount};
}

export function mentorshipView(w, id) {
  const s = society(w).mentorship;
  const name = x => displayName(w, w.actors[x]) ?? null;
  return {bonds: Object.values(s.bonds).filter(b => b.mentor === id || b.student === id).map(b => ({id: b.id, role: b.mentor === id ? 'mentor' : 'apprentice',
    mentor: b.mentor, mentorName: name(b.mentor), student: b.student, studentName: name(b.student), profession: b.profession, status: b.status,
    awaitingYou: b.status === 'proposed' && b.proposer !== id, started: b.started ?? null, days: b.days ?? 0, xpGiven: b.xpGiven, closed: b.closed ?? null})),
    rules: {studentTrust: STUDENT_TRUST, mentorTrust: MENTOR_TRUST, masteryGap: MIN_GAP},
    apprenticeships: apprenticeshipView(w, id)};
}
