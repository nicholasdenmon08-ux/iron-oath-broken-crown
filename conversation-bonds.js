// Reciprocal sharing builds lasting bonds (lane #22, owner canon D, 2026-12-20). Choice-based only: after you
// have spoken with someone today you may share something TRUE about your life (a family milestone, a loss, a
// journey, an accomplishment), chosen from facts the server lists; they may answer with something true of
// their own, and how you respond matters. No free text anywhere.
//
// Bond dimensions, kept on the EXISTING records (no parallel store), from the NPC's side toward you:
//   trust        relationships[you].trust (+ the other two trust stores) via society-common adjustTrust
//   familiarity  travelContacts[you].meetings (social-memory rememberMeeting) and what they remember of you
//   affection    relationships[you].affection (new field on the existing record; absent reads as neutral 20)
//   respect      relationships[you].respect   (likewise; absent reads as neutral 20)
// Memories: relationships[you].remembered (what you told them; capped) and .told (what they told you).
//
// Anti-farming: a fact counts once per person (novelty); at most two shares per person per day; gains shrink
// with each share in the last seven days; sharing alone never lifts affection or respect above 60, nor trust by
// more than 15 in total. Nothing here grants friendship, courtship, intimacy or loyalty: those keep their own
// systems and gates. Insensitive responses (making light of a loss) cost affection and trust.
//
// Privacy: only real records are offered (chronicle events, travel journal, missions you completed). Nothing
// that involves a concealed heir is ever offered or told; minors are never named (lines carry kinds and days,
// never names); a fact about the NPC is told only at the trust its kind needs. Players and Rowan are never
// subjects of these gains (their feelings are their own): sharing is with autonomous adult NPCs.
import {conversationAccess} from './conversation-access.js';
import {hiddenHeirs} from './heir-privacy.js';
import {adjustTrust, isAutonomousNpc} from './society-common.js';
import {createHash} from 'node:crypto';
import {displayName} from './npc-identity.js';

export const SHARE_CAP = 60, SHARE_TRUST_CAP = 15, SHARES_PER_DAY = 2, REMEMBER = 24, NEUTRAL = 20;
const DISCLOSE = {family: 45, history: 45, achievement: 45, grief: 60};   // trust an NPC needs to tell you
const BASE = {family: {affection: 3, respect: 0, trust: 1}, history: {affection: 1, respect: 2, trust: 1}, grief: {affection: 4, respect: 1, trust: 2}, achievement: {affection: 1, respect: 4, trust: 0}};
const h32 = s => createHash('sha256').update(s).digest().readUInt32BE(0);
const pick = (list, ...salt) => list[h32(salt.join(':')) % list.length];
const clamp = n => Math.max(0, Math.min(100, n));

function record(b, aId) { b.relationships ??= {}; return b.relationships[aId] ??= {}; }
export function bondOf(b, aId) {
  const r = b?.relationships?.[aId] ?? {}, m = b?.travelContacts?.[aId]?.meetings ?? 0;
  return {familiarity: clamp(m * 5 + (r.remembered?.length ?? 0) * 3), affection: r.affection ?? NEUTRAL, respect: r.respect ?? NEUTRAL};
}

// The facts about someone's own life that are TRUE and may be shared with `listener`.
export function lifeFacts(w, who, listener) {
  const a = w.actors[who], hidden = hiddenHeirs(w, listener), out = [];
  const family = new Set([a.id, ...(a.parentIds ?? []), a.spouse].filter(Boolean));
  for (const c of Object.values(w.actors)) if (c.parentIds?.includes(a.id)) family.add(c.id);
  for (const e of w.chronicles?.events ?? []) {
    const people = [e.actor, ...(e.related ?? [])];
    if (!people.some(p => family.has(p)) || people.some(p => hidden.has(p))) continue;
    if (!['birth', 'marriage', 'death', 'coming-of-age'].includes(e.type)) continue;
    if (e.type === 'death' && e.actor === a.id) continue;
    out.push({key: 'chronicle:' + e.id, kind: e.type === 'death' ? 'grief' : 'family', type: e.type, day: e.day});
  }
  for (const [i, j] of (a.travelJournal ?? []).entries()) if (j?.place && w.geography?.places?.[j.place])
    out.push({key: 'journey:' + j.day + ':' + j.place, kind: 'history', type: j.kind ?? 'journey', day: j.day, place: j.place, n: i});
  for (const m of Object.values(w.missions ?? {})) if (m.status === 'success' && m.assignment?.actorId === a.id)
    out.push({key: 'mission:' + m.id, kind: 'achievement', type: m.category ?? 'mission', day: m.assignment.due ?? m.created, title: m.title ?? null});
  return out.sort((x, y) => y.day - x.day);
}
const FACT_LABEL = {
  family: {birth: 'A child was born in your family', marriage: 'A marriage in your family', 'coming-of-age': 'Someone in your family came of age'},
  grief: {death: 'The death in your family'},
};
export function factLabel(w, f) {
  if (f.kind === 'history') return 'Your journey to ' + (w.geography.places[f.place]?.name ?? 'a distant place') + ' (day ' + f.day + ')';
  if (f.kind === 'achievement') return 'Your success: ' + (f.title ?? 'a task completed') + ' (day ' + f.day + ')';
  return (FACT_LABEL[f.kind]?.[f.type] ?? 'Family news') + ' (day ' + f.day + ')';
}

function sharingAllowed(w, id, other, opts = {}) {
  const a = w.actors[id], b = w.actors[other];
  if (!a?.alive || !b?.alive || !isAutonomousNpc(b)) throw Error('Sharing is with the people of the world, not other players');
  const access = conversationAccess(w, id, other, opts);
  if (!access.allowed) throw Error(access.reason);
  if (a.travelContacts?.[other]?.conversationDay !== w.day) throw Error('Speak with ' + displayName(w, b) + ' first');
  return {a, b, access};
}
// What you can share with them now (choices for the UI).
export function shareOptions(w, id, other, opts = {}) {
  let b; try { ({b} = sharingAllowed(w, id, other, opts)); } catch { return []; }
  const known = new Set((b.relationships?.[id]?.remembered ?? []).map(r => r.key));
  return lifeFacts(w, id, other).filter(f => !known.has(f.key)).slice(0, 6).map(f => ({intent: f.kind, about: f.key, label: factLabel(w, f)}));
}

const REACT = {
  family: {warm: ['What wonderful news. I am glad you told me.', 'Oh, that is a joy to hear!'], plain: ['That is good news. Thank you for telling me.', 'I am glad for your family.'], guarded: ['Is that so. Well, good.', 'I see. Good for your family.']},
  grief: {warm: ['I am so sorry. Thank you for trusting me with it.', 'Oh, my friend. I am sorry for your loss.'], plain: ['That is a hard thing. I am sorry.', 'I am sorry for your loss.'], guarded: ['That is a hard thing.', 'I am sorry to hear it.']},
  history: {warm: ['What a road you have travelled! Tell me more another time.', 'I would love to see that place one day.'], plain: ['A long way to go. You have seen more than most.', 'I have heard of the place.'], guarded: ['A long way.', 'Hm. I have heard of it.']},
  achievement: {warm: ['Well done! That took courage.', 'People should hear of that.'], plain: ['That is no small thing. Well done.', 'You have earned some credit for that.'], guarded: ['Is that so.', 'Hm. Well done, I suppose.']},
};
const TELL = {
  family: {birth: 'A child was born in my own family, on day {day}', marriage: 'There was a marriage in my family, on day {day}', 'coming-of-age': 'One of my family came of age, on day {day}'},
  grief: {death: 'Since you speak of it: we lost someone in my family too, on day {day}'},
  history: {_: 'I made a journey of my own once, to {place}, on day {day}'},
  achievement: {_: 'I had my own success once: {title}, on day {day}'},
};
export const RESPONSES = {
  grief: {empathise: 'Offer sympathy', ask: 'Ask them to tell you about it', change: 'Change the subject', 'make-light': 'Make light of it'},
  family: {empathise: 'Congratulate them', ask: 'Ask them to tell you more', change: 'Change the subject', 'make-light': 'Make light of it'},
  history: {empathise: 'Say it sounds hard-won', ask: 'Ask them to tell you more', change: 'Change the subject', 'make-light': 'Make light of it'},
  achievement: {empathise: 'Admire it', ask: 'Ask them to tell you more', change: 'Change the subject', 'make-light': 'Make light of it'},
};
const OUTCOME = {
  grief: {empathise: {affection: 4, trust: 2}, ask: {affection: 2, trust: 1}, change: {affection: -1}, 'make-light': {affection: -6, trust: -4, respect: -2}},
  family: {empathise: {affection: 3}, ask: {affection: 2}, change: {}, 'make-light': {affection: -1}},
  history: {empathise: {affection: 1, respect: 1}, ask: {affection: 2, respect: 1}, change: {}, 'make-light': {affection: -1}},
  achievement: {empathise: {affection: 2}, ask: {affection: 2}, change: {affection: -1}, 'make-light': {affection: -3, respect: -1}},
};
const ANSWER = {
  empathise: ['Thank you. That means more than you know.', 'You are kind to say so.'], ask: ['Since you ask, I will tell you, another evening, over a cup.', 'You really want to know? Then sit a while.'],
  change: ['Yes. Well. Let us talk of something else.', 'Of course.'], 'make-light': ['That is not something I joke about.', 'I would rather you had not said that.'],
  'make-light-ok': ['Ha! You may be right at that.', 'You always find the lighter side.'], 'ask-closed': ['I would rather not say more.', 'Another time, perhaps.'],
};

function apply(w, a, b, d, sharing) {
  const r = record(b, a.id), out = {};
  for (const k of ['affection', 'respect']) if (d[k]) {
    const cur = r[k] ?? NEUTRAL, next = d[k] > 0 ? (sharing ? Math.min(cur + d[k], Math.max(cur, SHARE_CAP)) : clamp(cur + d[k])) : clamp(cur + d[k]);
    if (next !== cur) { r[k] = next; out[k] = next - cur; }
  }
  if (d.trust) {
    let t = d.trust;
    if (t > 0 && sharing) { const used = r.sharingTrust ?? 0; t = Math.min(t, SHARE_TRUST_CAP - used); if (t > 0) r.sharingTrust = used + t; }
    if (t) { adjustTrust(w, b.id, a.id, t); out.trust = t; }
  }
  return out;
}

// You share a fact. Returns their reaction, what changed, and (perhaps) something true they tell you in return.
export function shareWith(w, id, other, body = {}, opts = {}) {
  const {a, b, access} = sharingAllowed(w, id, other, opts), r = record(b, id);
  const fact = lifeFacts(w, id, other).find(f => f.key === body.about && f.kind === body.intent);
  if (!fact) throw Error('That is not something you can share');
  const name = displayName(w, b), guarded = access.tier === 'guarded' || access.tier === 'refused';
  r.remembered ??= [];
  if (r.remembered.some(x => x.key === fact.key)) return {status: 'known', lines: [name + ': You told me of this before.'], changes: {}};
  r.sharing ??= {day: -1, count: 0, days: []};
  if (r.sharing.day === w.day && r.sharing.count >= SHARES_PER_DAY) throw Error(name + ' has heard enough for one day');
  const recent = r.sharing.days.filter(d => d > w.day - 7).length;
  const p = b.personality ?? {}, base = {...BASE[fact.kind]};
  if (fact.kind === 'grief' && (p.compassion ?? 0) >= 70) { base.affection = Math.round(base.affection * 1.5); base.trust += 1; }
  if (fact.kind === 'history' && (p.curiosity ?? 0) >= 70) base.affection += 1;
  if (fact.kind === 'achievement' && (p.pride ?? 0) >= 70) base.respect = Math.round(base.respect / 2);
  const factor = (guarded ? .5 : 1) / (1 + recent * .5);
  const d = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, Math.floor(v * factor)]));
  const changes = apply(w, a, b, d, true);
  r.remembered.push({key: fact.key, kind: fact.kind, type: fact.type, day: w.day, factDay: fact.day, place: fact.place ?? null, title: fact.title ?? null});
  r.remembered = r.remembered.slice(-REMEMBER);
  if (r.sharing.day !== w.day) { r.sharing.day = w.day; r.sharing.count = 0; }
  r.sharing.count++; r.sharing.days = [...r.sharing.days.filter(x => x > w.day - 7), w.day];
  const tone = guarded ? 'guarded' : (p.charm ?? 0) >= 70 || (p.compassion ?? 0) >= 70 ? 'warm' : 'plain';
  const lines = [name + ': ' + pick(REACT[fact.kind][tone], b.id, id, fact.key)];
  // reciprocity: something true of their own, if they trust you enough for its kind
  let reciprocal = null;
  const told = new Set((r.told ?? []).map(x => x.key));
  const theirs = lifeFacts(w, b.id, id).filter(f => !told.has(f.key) && Math.round(socialTrustOf(b, id)) >= DISCLOSE[f.kind]);
  if (theirs.length && Object.values(changes).some(v => v > 0)) {
    const f = theirs.find(x => x.kind === fact.kind) ?? theirs[0];
    const text = fill((TELL[f.kind][f.type] ?? TELL[f.kind]._), {day: f.day, place: w.geography?.places?.[f.place]?.name, title: f.title});
    if (text) {
      r.pendingShare = {key: f.key, kind: f.kind, type: f.type, day: w.day};
      lines.push(name + ': ' + text + '.');
      reciprocal = {kind: f.kind, responses: Object.entries(RESPONSES[f.kind]).map(([response, label]) => ({response, label}))};
    }
  }
  return {status: 'shared', lines, changes, reciprocal, bond: bondOf(b, id)};
}

// Your response to what they told you.
export function respondTo(w, id, other, body = {}, opts = {}) {
  const {a, b} = sharingAllowed(w, id, other, opts), r = record(b, id), s = r.pendingShare;
  if (!s || s.day !== w.day) throw Error('There is nothing to answer');
  if (!Object.hasOwn(RESPONSES[s.kind], body.response)) throw Error('Choose a response');
  const p = b.personality ?? {};
  let d = {...OUTCOME[s.kind][body.response]}, say = body.response;
  if (body.response === 'ask' && (p.discretion ?? 0) >= 70) { d = {}; say = 'ask-closed'; }
  if (body.response === 'make-light' && s.kind === 'family' && (p.charm ?? 0) >= 70) { d = {affection: 1}; say = 'make-light-ok'; }
  const changes = apply(w, a, b, d, false);
  r.told = [...(r.told ?? []), {key: s.key, kind: s.kind, day: w.day, response: body.response}].slice(-REMEMBER);
  delete r.pendingShare;
  const insensitive = Object.values(changes).some(v => v < 0) && body.response === 'make-light';
  return {status: insensitive ? 'hurt' : 'answered', lines: [displayName(w, b) + ': ' + pick(ANSWER[say], b.id, id, s.key)], changes, bond: bondOf(b, id)};
}

// For the dialogue grammar: something they remember you told them, to bring up themselves (not the same day,
// not more than once a fortnight). Marks it recalled.
export function recallFor(w, a, b) {
  const list = b.relationships?.[a.id]?.remembered ?? [];
  const item = [...list].reverse().find(x => x.day < w.day && !(x.recalled > w.day - 14));
  if (!item) return null;
  item.recalled = w.day;
  return {kind: item.kind, type: item.type, place: item.place ? w.geography?.places?.[item.place]?.name ?? null : null, title: item.title ?? null, daysAgo: w.day - item.day};
}
const socialTrustOf = (b, id) => { const v = [b?.relationships?.[id]?.trust, b?.trust?.[id], b?.travelContacts?.[id]?.trust].filter(Number.isFinite); return v.length ? clamp(v.reduce((s, n) => s + n, 0) / v.length) : 50; };
function fill(s, H) { let ok = true; const o = s.replace(/\{(\w+)\}/g, (_, k) => { if (H[k] == null) ok = false; return H[k] ?? ''; }); return ok ? o : null; }
