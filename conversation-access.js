// Conversation access (lane #22, owner canon A and B, 2026-12-20). ONE server-side decision for whether, and
// in what register, someone will speak with a character: conversationAccess(w, viewerId, otherId) returns
// {allowed, tier, code, reason, relation, register, ...}. tavernConversation (social-memory.js) enforces it and
// the settlement view (settlement-view.js) shows the same decision, so the UI never guesses.
//
// Canon A: inhabitants and citizens of your OWN realm (actor.realm, actual citizenship, never mere presence)
//   talk with you without a minimum personal trust, unless unrest or hostility that is RELEVANT to you
//   warrants refusing; the refusal says why. Unrest you have no part in never closes a conversation.
// Canon B: lordship and rank matter independently of trust. Your own subjects acknowledge their lord even at
//   low trust (tier 'official': petitions and lawful requests). Rank grants official access, never friendship,
//   secrets, consent or unlimited authority: privileged requests keep their trust gates (privilegedAccess).
//
// Unchanged safety rules, checked first: no conversation involving a minor (by recorded age, or an age not
// yet established), concealed heirs are unreachable exactly as if they did not exist, and players and Rowan
// still have to consent (social-memory.js checks consent; their trust gate stays).
//
// Leaf module: imports only leaf modules (npc-identity.js included), so settlement-view.js and social-memory.js can both use it without
// an import cycle. residenceOf is passed in by the caller (it lives in settlement-view.js).
import {hiddenHeirs} from './heir-privacy.js';
import {civilEnemies} from './rebellion.js';
import {displayName} from './npc-identity.js';

// Trust a FOREIGNER (or a player, or Rowan) must hold in you before they will talk. Unchanged value.
export const TALK_TRUST = 25;
// Regional unrest at or above which people refuse to talk with someone who rules them there.
export const UNREST_REFUSE = 70;
// Fealty grievance: the same thresholds rebellion.js uses for a vassal to turn rebel.
const GRIEVANCES = 2, GRIEVANCE_LOYALTY = 30;
// Parley (owner, 2026-12-20: enemy parley is context-dependent; 60 is the tested proposal). A rebel against you,
// or someone whose realm is at war with yours, will still parley, guardedly, with someone they personally trust
// this much. Sworn rivals are not refused at all: they talk in the guarded tier.
export const HOSTILE_PARLEY = 60;
// Loyalty of a region you hold authority in, at or below which its people refuse you (PROVISIONAL, owner
// 2026-12-20: unrest, legitimacy and loyalty all affect access to a lord; scripts/lord-access-sim.mjs reports
// how often these thresholds refuse on seeded worlds). Legitimacy is the lordship record itself: oath, holding,
// crown or household; a renounced oath or a rebel coalition is no legitimacy at all (the 'rebel' relation).
export const LOYALTY_REFUSE = 25;
// Privileged requests keep trust gates; rank never lowers them. The values mirror the systems that act on
// them (employment.js MIN_TRUST, relationships.js FRIEND_TRUST and INTRODUCER_TRUST, intelligence.js agent
// recruitment at 50); tests/conversation-access.test.js checks they stay in step.
export const PRIVILEGED_TRUST = {audience: 45, employ: 30, friendship: 55, introduction: 50, recruit: 50, favour: 60, secret: 70, sensitive: 75};

const clamp = n => Math.max(0, Math.min(100, n));
// The same reading social-memory.js socialTrust uses (no parallel trust store).
export const trustIn = (a, id) => { const v = [a?.relationships?.[id]?.trust, a?.trust?.[id], a?.travelContacts?.[id]?.trust].filter(Number.isFinite); return v.length ? clamp(v.reduce((s, n) => s + n, 0) / v.length) : 50; };
const rankOf = a => Number.isFinite(a?.rank) ? a.rank : 0;
const placeName = (w, id) => w.geography?.places?.[id]?.name ?? null;
const realmRegions = (w, realm) => Object.values(w.regions ?? {}).filter(r => r.realm === realm).map(r => r.id);
const requiresConsent = b => b.kind === 'player' || !!b.accountId || b.id === 'rowan';

// Is `lordId` the rightful lord of `subject`? Every route is a real record; returns the reasons (empty if not).
// A sworn oath (fealty.js), holding the place they live (geography owner or governor), ruling their region
// (region owner), or a household they serve in (employment.js contracts). Holding and crown need actual
// citizenship of that realm (actor.realm), never mere presence.
export function lordshipOf(w, lordId, subject, {residence} = {}) {
  if (!lordId || !subject || lordId === subject.id) return [];
  const out = [], home = residence?.(w, subject), place = home && w.geography?.places?.[home], region = w.regions?.[subject.regionId];
  if (w.fealty?.[subject.id]?.lord === lordId) out.push({route: 'oath', text: 'sworn to you by oath'});
  // holding and crown count only for the realm's own citizens: a visitor passing through is no one's subject
  const citizen = !!region && !!subject.realm && region.realm === subject.realm;
  if (citizen && place && (place.owner === lordId || place.governor === lordId)) out.push({route: 'holding', text: 'they live in ' + place.name + ', which you hold'});
  if (citizen && region.owner === lordId) out.push({route: 'crown', text: 'you rule ' + (region.name ?? 'their realm')});
  for (const c of Object.values(w.society?.employment?.contracts ?? {})) if (c?.status === 'active' && c.worker === subject.id && c.employer?.type === 'household' && c.employer.id === lordId) { out.push({route: 'household', text: 'they serve in your household'}); break; }
  return out;
}

// Who `b` is to the viewer `a`. Rebels first (an oath renounced or a rebel coalition against you), then
// lordship both ways, then realm citizenship and rank.
export function relationOf(w, a, b, opts = {}) {
  const rebel = b.rebelAgainst === a.id || civilEnemies(w, a.id, b.id) ||
    Object.values(w.rebellions?.coalitions ?? {}).some(c => c.status === 'active' && c.lord === a.id && c.members?.[b.id] === 'rebel');
  const subjectOf = lordshipOf(w, a.id, b, opts), liegeOf = lordshipOf(w, b.id, a, opts);
  const sameRealm = !!a.realm && a.realm === b.realm;
  if (rebel) return {relation: 'rebel', lordship: subjectOf, sameRealm};
  if (subjectOf.length) return {relation: 'subject', lordship: subjectOf, sameRealm};
  if (liegeOf.length) return {relation: 'liege', lordship: liegeOf, sameRealm};
  if (sameRealm) return {relation: rankOf(a) >= 3 && rankOf(b) >= 3 ? 'fellow-noble' : 'citizen', lordship: [], sameRealm};
  return {relation: rankOf(b) >= 3 || b.kind === 'authority' ? 'foreign-lord' : 'foreign', lordship: [], sameRealm};
}

// Are the two realms at war (w.treaties, keyed by region pairs)?
function realmsAtWar(w, a, b) {
  if (!a.realm || !b.realm || a.realm === b.realm) return false;
  const A = new Set(realmRegions(w, a.realm)), B = new Set(realmRegions(w, b.realm));
  return Object.entries(w.treaties ?? {}).some(([k, v]) => v === 'war' && (([x, y]) => (A.has(x) && B.has(y)) || (A.has(y) && B.has(x)))(k.split(':')));
}

// Unrest in the speaker's region, and whether it is about the viewer: it is relevant only when the viewer
// holds authority there (their lord, the region's ruler, the holder of a place in it, or a lord of an estate
// in it). Otherwise it is someone else's quarrel and does not close the conversation.
export function unrestFor(w, a, b, rel) {
  const r = w.regions?.[b.regionId];
  if (!r) return {region: null, level: 0, high: false, relevant: false};
  const level = Number.isFinite(r.unrest) ? r.unrest : 0, high = level >= UNREST_REFUSE;
  const holdsHere = rel.relation === 'subject' || r.owner === a.id || high &&
    Object.values(w.geography?.places ?? {}).some(p => p.region === r.id && (p.owner === a.id || p.governor === a.id)) ||
    Object.values(w.fiefdoms ?? {}).some(f => f.regionId === r.id && f.lords?.includes(a.id));
  const loyalty = Number.isFinite(r.loyalty) ? r.loyalty : 50;
  return {region: r.id, regionName: r.name ?? r.id, level, high, relevant: high && holdsHere, holdsHere, loyalty, disloyal: holdsHere && loyalty <= LOYALTY_REFUSE};
}

// How they address you and how much deference they show (0-100): rank, legitimacy (a real lordship record),
// reputation (renown) and unrest. Used by the dialogue grammar; never grants anything by itself.
function registerOf(w, a, b, rel, unrest) {
  const region = w.regions?.[b.regionId], ruler = region?.owner === a.id;
  const deference = clamp(50 + (rankOf(a) - rankOf(b)) * 12 + Math.min(15, (a.renown ?? 0) / 10) +
    (rel.relation === 'subject' ? 20 : rel.relation === 'liege' ? -20 : rel.relation === 'rebel' ? -40 : 0) - (unrest.high && unrest.holdsHere ? 15 : 0) +
    (unrest.holdsHere ? Math.round(((unrest.loyalty ?? 50) - 50) / 5) : 0));
  const address = {subject: ruler ? 'Your Grace' : 'my liege', liege: 'my sworn one', 'fellow-noble': 'my peer', citizen: rankOf(a) > rankOf(b) ? 'your honour' : 'neighbour',
    foreign: 'traveller', 'foreign-lord': rankOf(a) >= 3 ? 'my peer from abroad' : 'stranger', rebel: rankOf(a) >= 3 ? 'my former lord' : 'you'}[rel.relation];
  return {register: rel.relation, address, deference: Math.round(deference)};
}

const unavailable = {allowed: false, tier: 'refused', code: 'unavailable', reason: 'Conversation unavailable'};

// The single decision. opts.residence: residenceOf from settlement-view.js (so holdings count).
export function conversationAccess(w, viewerId, otherId, opts = {}) {
  const a = w.actors?.[viewerId], b = w.actors?.[otherId];
  if (!a?.alive || !b?.alive || viewerId === otherId) return {...unavailable};
  // concealed heirs: indistinguishable from nobody (no relation, no reason that reveals them)
  if (hiddenHeirs(w, viewerId).has(otherId)) return {...unavailable};
  if (a.age < 18 || b.age < 18 || a.provisionalAge === true || b.provisionalAge === true)
    return {allowed: false, tier: 'refused', code: 'minor', reason: 'Conversations with minors are not available'};
  // the name every other view shows (npc-identity.js): registry labels ("Ashford inhabitant 95") are never shown
  const name = displayName(w, b), trust = Math.round(trustIn(b, viewerId)), rel = relationOf(w, a, b, opts), unrest = unrestFor(w, a, b, rel);
  const base = {relation: rel.relation, lordship: rel.lordship.map(l => l.text), trust, unrest: {region: unrest.region, regionName: unrest.regionName, level: unrest.level, high: unrest.high, relevant: unrest.relevant, loyalty: unrest.loyalty}, ...registerOf(w, a, b, rel, unrest)};
  const rival = b.relationships?.[viewerId]?.bond === 'rival';
  // a sworn rival talks, but never more openly than guarded (owner, 2026-12-20)
  const done = (allowed, tier, code, reason, needed = null) => {
    if (allowed && rival && tier !== 'guarded') { tier = 'guarded'; reason += ' They regard you as a rival and stay guarded.'; }
    else if (allowed && rival) reason += ' They regard you as a rival.';
    return {allowed, tier, code, reason, needed, ...base, rival, privileged: privilegedSummary(w, a, b, rel, trust, allowed)};
  };

  // Players and Rowan: consent (checked by the caller) plus the long-standing trust gate; rank and realm do
  // not compel another person (or Rowan) to talk.
  if (requiresConsent(b)) {
    if (trust < TALK_TRUST) return done(false, 'refused', 'trust', name + ' is wary of you and declines to talk for now. Trust grows through hospitality, shared meals and introductions.', TALK_TRUST);
    return done(true, 'conversation', 'consent', name + ' will talk if they agree to.', TALK_TRUST);
  }
  // Hostility that is about you.
  if (rel.relation === 'rebel')
    return trust < HOSTILE_PARLEY ? done(false, 'refused', 'rebel', name + ' has renounced your authority and will not speak with you' + (a.rank >= 3 ? ' while they stand against you' : '') + '.', HOSTILE_PARLEY)
      : done(true, 'guarded', 'parley', name + ' stands against your authority, but trusts you enough to parley.', HOSTILE_PARLEY);
  if (realmsAtWar(w, a, b))
    return trust < HOSTILE_PARLEY ? done(false, 'refused', 'war', name + ' will not speak with someone from ' + a.realm + ' while ' + b.realm + ' and ' + a.realm + ' are at war.', HOSTILE_PARLEY)
      : done(true, 'guarded', 'parley', b.realm + ' and ' + a.realm + ' are at war, but ' + name + ' trusts you enough to parley.', HOSTILE_PARLEY);
  // Unrest that is about you: your rule, or your own vassal's grievances.
  const oath = w.fealty?.[b.id];
  if (rel.relation === 'subject' && oath?.lord === viewerId && (oath.grievances ?? 0) >= GRIEVANCES && (oath.loyalty ?? 100) <= GRIEVANCE_LOYALTY)
    return done(false, 'refused', 'grievance', name + ' has unanswered grievances against you (' + oath.grievances + ') and will not speak until they are addressed.');
  if (unrest.disloyal)
    return done(false, 'refused', 'loyalty', 'Loyalty in ' + unrest.regionName + ' has fallen to ' + unrest.loyalty + ', and you hold authority here: ' + name + ' will not talk with you until you win the people back.');
  if (unrest.relevant)
    return done(false, 'refused', 'unrest', 'Unrest in ' + unrest.regionName + ' runs high (' + unrest.level + '), and you hold authority here: ' + name + ' blames those who rule and will not talk with you until it eases.');
  const unrelated = unrest.high ? ' Unrest runs high in ' + unrest.regionName + ', but ' + name + ' does not hold you to blame.' : '';
  // Your own subjects acknowledge their lord whatever their personal trust.
  if (rel.relation === 'subject')
    return done(true, 'official', 'lordship', name + ' acknowledges you as their lord (' + rel.lordship.map(l => l.text).join('; ') + '): they will hear you and bring petitions, but friendship and confidences are earned.' + unrelated);
  if (rel.relation === 'liege')
    return done(true, 'conversation', 'liege', name + ' is your lord (' + rel.lordship.map(l => l.text.replace(/^you /, 'they ').replace(/^sworn to you/, 'you are sworn to them').replace(/which you hold/, 'which they hold').replace(/your household/, 'their household')).join('; ') + ') and will speak with you as one of their own.' + unrelated);
  // Your own realm: no trust minimum (canon A).
  if (rel.sameRealm)
    return done(true, trust < TALK_TRUST ? 'guarded' : 'conversation', 'citizen', (rel.relation === 'fellow-noble' ? name + ' is a fellow noble of ' + b.realm : name + ' is a fellow citizen of ' + b.realm) + (trust < TALK_TRUST ? ' and will talk, though they are guarded with you.' : ' and will talk with you.') + unrelated);
  // Foreigners: the trust gate applies.
  if (trust < TALK_TRUST)
    return done(false, 'refused', 'trust', name + ' is wary of you and declines to talk for now. Trust grows through hospitality, shared meals and introductions.', TALK_TRUST);
  return done(true, trust < 45 ? 'guarded' : 'conversation', rel.relation === 'foreign-lord' ? 'foreign-lord' : 'foreign', (rel.relation === 'foreign-lord' ? name + ' is a lord of ' + b.realm : name + ' is from ' + b.realm) + ' and will talk with you as a foreigner they have come to trust.' + unrelated, TALK_TRUST);
}

// Privileged requests: each keeps its trust gate; lordship opens only official business (petitions, lawful
// requests, an audience with your own lord), never friendship, secrets, favours or recruitment.
export function privilegedAccess(w, viewerId, otherId, kind, opts = {}) {
  const base = conversationAccess(w, viewerId, otherId, opts), p = base.privileged?.[kind];
  if (!p) return {allowed: false, reason: base.allowed ? 'Unknown request' : base.reason, needed: null};
  return p;
}
function privilegedSummary(w, a, b, rel, trust, talking) {
  const out = {};
  for (const [kind, needed] of Object.entries(PRIVILEGED_TRUST)) {
    let allowed = talking && trust >= needed;
    // An audience with a lord: open to their own sworn people and to fellow nobles of the realm, else by trust.
    if (kind === 'audience' && talking && (rel.relation === 'liege' || rel.relation === 'fellow-noble')) allowed = true;
    out[kind] = {allowed, needed, reason: !talking ? 'They will not speak with you' : allowed ? 'Available' : 'Needs trust ' + needed + ' (currently ' + trust + ')' + (rel.relation === 'subject' ? ': being their lord does not make you their confidant' : '')};
  }
  // Official business follows lordship, not trust.
  out.petition = {allowed: talking && rel.relation === 'subject', needed: null, reason: rel.relation === 'subject' ? (talking ? 'As their lord you hear their petitions' : 'They will not speak with you') : 'Only their own lord hears their petitions'};
  out.lawfulRequest = {allowed: talking && rel.relation === 'subject', needed: null, reason: rel.relation === 'subject' ? (talking ? 'A lawful request within your authority' : 'They will not speak with you') : 'You have no authority over them'};
  return out;
}
