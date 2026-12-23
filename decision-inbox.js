// Decision inbox, phase 1 (lane #24): a READ-ONLY view over the decisions already waiting for one character.
// It creates no events, stores nothing, changes no rule and offers no new action. Every item is built from a
// pending record that an existing module already holds, uses that module's own deadline test, and carries a deep
// link (page + target) to the existing screen where the player answers it with the existing controls.
// Privacy: an item is only ever built for the viewer it is addressed to. The counterparty ("who") is named only
// when they are an adult (the canonical isMinor) and not an heir hidden from this viewer by heir privacy;
// otherwise "who" is null and no identifier leaks. Titles are fixed server text and never contain a name.
import {isMinor} from './society-common.js';
import {hiddenHeirs} from './heir-privacy.js';

// Urgency comes only from the source's own deadline: days left on the last game day it can still be answered.
const URGENCY = {urgent: 3, soon: 2, normal: 1, open: 0};
export function urgencyFor(day, dueDay) {
  if (dueDay == null) return 'open';
  const left = dueDay - day;
  return left <= 1 ? 'urgent' : left <= 3 ? 'soon' : 'normal';
}

const vals = x => (x && typeof x === 'object' ? Object.values(x) : []);
const pretty = t => String(t ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ');

// Each adapter: [source, page (an existing mobile.html panel), list(w, id) -> raw items].
// A raw item is {key, kind, title, who (actor id or null), dueDay (last answerable game day or null), target}.
// The deadline arithmetic mirrors each source's own refusal test (noted per adapter) and never invents a new one.
export const SOURCES = [
  // engine.js decide(): w.day < m.expires. Only dispatches addressed to this character (targetId).
  ['missions', 'Missions', (w, id) => vals(w.missions)
    .filter(m => m.targetId === id && m.status === 'available' && !m.responses?.[id] && w.day < m.expires)
    .map(m => ({key: m.id, kind: 'dispatch:' + (m.obligation ?? 'optional'), title: 'Dispatch: ' + (m.title ?? m.name ?? pretty(m.templateId)),
      who: m.issuerId, dueDay: m.expires - 1, target: {missionId: m.id}}))],
  // intrigue.js respond: o.to === id, pending; court tick expires after 14 days (w.day - o.day > 14).
  ['court', 'Court', (w, id) => vals(w.court?.offers)
    .filter(o => o.to === id && o.status === 'pending' && w.day - o.day <= 14)
    .map(o => ({key: o.id, kind: 'court:' + o.type, title: 'Court offer: ' + pretty(o.type), who: o.from, dueDay: o.day + 14, target: {offer: o.id}}))],
  // dynastic.js: o.to === id, pending, w.day - o.day <= 14.
  ['dynastic', 'Dynastic marriage', (w, id) => vals(w.dynastic?.offers)
    .filter(o => o.to === id && o.status === 'pending' && w.day - o.day <= 14)
    .map(o => ({key: o.id, kind: 'marriage-proposal', title: 'Marriage proposal', who: o.from, dueDay: o.day + 14, target: {offer: o.id}}))],
  // battle-command.js settle: o.to === id, pending, w.day - o.day <= 7. Keyed by the offering commander.
  ['battle-command', 'Military', (w, id) => Object.entries(w.battleCommand?.offers ?? {})
    .filter(([, o]) => o.to === id && o.status === 'pending' && w.day - o.day <= 7)
    .map(([k, o]) => ({key: k, kind: 'surrender:' + (o.terms === 'prisoner' ? 'prisoner' : 'safe-passage'), title: 'Offer of surrender', who: o.from, dueDay: o.day + 7, target: {from: o.from}}))],
  // advancement.js accept/purchase: o.worker === id, pending, o.expires >= w.day.
  ['advancement', 'Guilds & contracts', (w, id) => vals(w.advancement?.offers)
    .filter(o => o.worker === id && o.status === 'pending' && o.expires >= w.day)
    .map(o => ({key: o.id, kind: o.kind === 'property' ? 'property-sale' : 'employment', title: o.kind === 'property' ? 'Offer to sell you a property' : 'Offer of employment' + (o.profession ? ': ' + pretty(o.profession) : ''),
      who: o.employer, dueDay: o.expires, target: {offer: o.id}}))],
  // intelligence.js accept / doubleAccept: o.target === id, pending, o.expires >= w.day.
  ['intelligence', 'Intelligence and household', (w, id) => [
    ...vals(w.intelligenceNetwork?.offers).filter(o => o.target === id && o.status === 'pending' && o.expires >= w.day)
      .map(o => ({key: o.id, kind: 'agent-offer', title: 'Offer to serve as an agent', who: o.owner, dueDay: o.expires, target: {offer: o.id}})),
    ...vals(w.intelligenceNetwork?.doubleOffers).filter(o => o.target === id && o.status === 'pending' && o.expires >= w.day)
      .map(o => ({key: o.id, kind: 'double-offer', title: 'Covert offer', who: o.owner, dueDay: o.expires, target: {offer: o.id}}))]],
  // service.js accept/decline: requests keyed by the follower, q.lord === id. No deadline in the source.
  ['service', 'Service', (w, id) => Object.entries(w.service?.requests ?? {})
    .filter(([, q]) => q?.lord === id)
    .map(([k, q]) => ({key: k, kind: 'service-request', title: 'Request to enter your service' + (q.role ? ' as ' + pretty(q.role) : ''), who: k, dueDay: null, target: {other: k}}))],
  // politics.js respond: r.to === id, pending. No deadline in the source.
  ['politics', 'Fealty', (w, id) => vals(w.politics?.requests)
    .filter(r => r.to === id && r.status === 'pending')
    .map(r => ({key: r.id, kind: 'fealty-request', title: 'Request: ' + pretty(r.action), who: r.from, dueDay: null, target: {request: r.id}}))],
  // fertility-services.js: o.target === id, pending, o.expires >= w.day. (Same page nav-shell already links.)
  ['fertility-services', 'Family', (w, id) => vals(w.fertilityServices?.offers)
    .filter(o => o.target === id && o.status === 'pending' && o.expires >= w.day)
    .map(o => ({key: o.id, kind: 'family-service', title: 'Family service offered', who: o.provider, dueDay: o.expires, target: {offer: o.id}}))],
  // economy.js rentAccept: l.tenant === id, pending, l.expires >= w.day.
  ['lease', 'Estates and commerce', (w, id) => vals(w.economy?.leases)
    .filter(l => l.tenant === id && l.status === 'pending' && l.expires >= w.day)
    .map(l => ({key: l.id, kind: 'lease', title: 'Lease offered', who: l.landlord, dueDay: l.expires, target: {lease: l.id}}))],
  // economy.js resolveClaim: pending claim on an estate in a region this character owns. No deadline.
  ['regency-claim', 'Estates and commerce', (w, id) => vals(w.economy?.claims)
    .filter(c => c.status === 'pending' && c.claimant !== id && w.regions?.[w.geography?.places?.[w.estates?.records?.[c.property]?.place]?.region]?.owner === id)
    .map(c => ({key: c.id, kind: 'regency-claim', title: 'Regency claim to judge', who: c.claimant, dueDay: null, target: {claim: c.id}}))],
  // fealty.js: a vassal's aid petition answered by the lord (w.day > due refuses), a levy answered by the vassal.
  ['fealty', 'Feudal obligations', (w, id) => Object.entries(w.fealty ?? {}).flatMap(([v, f]) => [
    ...(f?.lord === id && f.aid?.status === 'pending' && w.day <= f.aid.due
      ? [{key: 'aid:' + v, kind: 'aid-petition:' + f.aid.kind, title: 'Petition for ' + pretty(f.aid.kind), who: v, dueDay: f.aid.due, target: {vassal: v}}] : []),
    ...(v === id && f?.levy?.status === 'pending' && w.day <= f.levy.due
      ? [{key: 'levy:' + v, kind: 'levy', title: 'Summons to send ' + f.levy.count + ' troops', who: f.lord, dueDay: f.levy.due, target: {}}] : [])])],
  // succession.js: asylum (host answers, w.day > due refuses), departure (former ruler answers),
  // defections (o.to === id, w.day <= deadline) and council motions (voter, not yet voted, w.day <= deadline).
  ['succession', null, (w, id) => {
    const s = w.succession ?? {}, out = [];
    for (const d of w.displacedDynasties ?? []) {
      if (d.restored) continue;
      const o = d.asylum;
      if (o?.host === id && o.status === 'pending' && w.day <= o.due)
        out.push({key: 'asylum:' + d.former + ':' + d.region, kind: 'asylum', title: 'Request for asylum', who: d.former, dueDay: o.due, page: 'Sovereign decisions', target: {other: d.former, region: d.region}});
      const p = o?.departure;
      if (d.former === id && p?.status === 'pending' && w.day <= p.due)
        out.push({key: 'departure:' + d.region, kind: 'departure', title: 'Your host asks you to depart', who: o.host, dueDay: p.due, page: 'Sovereign decisions', target: {region: d.region}});
    }
    for (const o of vals(s.defections)) if (o.to === id && o.status === 'pending' && w.day <= o.deadline)
      out.push({key: 'defection:' + o.id, kind: 'defection', title: 'Offer of allegiance', who: o.from, dueDay: o.deadline, page: 'Succession and councils', target: {record: o.id}});
    for (const m of vals(s.motions)) if (m.status === 'pending' && w.day <= m.deadline && m.voters?.includes(id) && !Object.hasOwn(m.votes ?? {}, id) && w.fealty?.[id]?.lord === m.lord)
      out.push({key: 'motion:' + m.id, kind: 'council-motion', title: 'Council vote: ' + pretty(m.policy), who: m.lord, dueDay: m.deadline, page: 'Succession and councils', target: {record: m.id}});
    return out;
  }],
  // governance.js answer: the advisor answers within 14 days (w.day - old.day <= 14).
  ['governance', 'Governance', (w, id) => Object.entries(w.governance?.appointments ?? {})
    .filter(([, x]) => x?.advisor === id && x.status === 'pending' && w.day - x.day <= 14)
    .map(([k, x]) => ({key: k, kind: 'appointment:' + (x.office ?? 'steward'), title: 'Appointment offered: ' + (x.office ?? 'steward'), who: x.ruler, dueDay: x.day + 14, target: {region: x.region, office: x.office ?? 'steward'}}))],
  // world-depth.js familyPact: a member who has not yet consented to a pending pact. No deadline.
  ['family-pact', 'Pacts and sacred journeys', (w, id) => Object.entries(w.worldDepth?.pacts ?? {})
    .filter(([, p]) => p?.status === 'pending' && p.members?.includes(id) && !p.consents?.includes(id))
    .map(([k, p]) => ({key: k, kind: 'family-pact', title: 'Family pact awaiting your consent', who: null, dueDay: null, target: {bond: k}}))],
  // hospitality.js respond: e.guests[id] === 'pending', w.day <= e.due.
  ['hospitality', 'Feasts and hospitality', (w, id) => vals(w.hospitality?.events)
    .filter(e => e.status === 'pending' && e.guests?.[id] === 'pending' && w.day <= e.due && e.host !== id)
    .map(e => ({key: e.id, kind: 'invitation:' + e.kind, title: 'Invitation: ' + pretty(e.kind), who: e.host, dueDay: e.due, target: {event: e.id}}))],
  // rebellion.js accept: a rebel member who has not voted on the lord's settlement, w.day <= due.
  ['rebellion', 'Rebellions and loyalists', (w, id) => vals(w.rebellions?.coalitions)
    .filter(c => c.status === 'active' && c.members?.[id] === 'rebel' && c.offer?.status === 'pending' && w.day <= c.offer.due && !c.offer.votes?.[id])
    .map(c => ({key: c.id, kind: 'settlement-offer', title: 'Settlement offered: ' + c.offer.gold + ' gold', who: c.lord, dueDay: c.offer.due, target: {id: c.id}}))],
  // accords.js answerAccord: an agreement offered to this ruler, while w.day <= o.due.
  ['agreement', 'War and peace', (w, id) => vals(w.accords?.offers)
    .filter(o => o.ruler === id && w.day <= o.due && w.regions?.[o.to]?.owner === id)
    .map(o => ({key: o.id, kind: 'accord:' + o.kind, title: 'Another ruler offers an agreement', who: o.by, dueDay: o.due, target: {offer: o.id}}))],
  // lordship.js answer: a subject's petition to the ruler, while w.day <= q.due.
  ['petition', 'Household and works', (w, id) => vals(w.lordship?.petitions)
    .filter(q => q.to === id && q.status === 'pending' && w.day <= q.due && w.regions?.[q.region]?.owner === id)
    .map(q => ({key: q.id, kind: 'petition:' + q.kind, title: 'A subject brings a petition', who: q.from, dueDay: q.due, target: {petition: q.id}}))],
  // realm-wars.js answerPeace: terms offered to the ruler who speaks for the other side, while w.day <= offer.due.
  ['realm-war', 'War and peace', (w, id) => vals(w.realmWars?.records)
    .filter(x => x.status === 'active' && x.offer && w.day <= x.offer.due && x.rulers[x.offer.by === 'attacker' ? 'defender' : 'attacker'] === id)
    .map(x => ({key: x.id + ':' + x.offer.day, kind: 'peace-terms', title: 'Terms of peace await your answer', who: x.rulers[x.offer.by], dueDay: x.offer.due, target: {id: x.id}}))],
  // diplomacy.js: Sir Rowan's accord proposal to this sovereign while w.day < p.deadline (as release-notices.js).
  ['accord', 'Overview', (w, id) => (w.diplomacy?.plans ?? [])
    .filter(p => p.sovereign === id && p.status === 'active' && p.stage === 'proposal' && w.day < p.deadline)
    .map(p => ({key: p.id, kind: 'accord', title: 'An envoy awaits your answer', who: 'rowan', dueDay: p.deadline - 1, target: {planId: p.id}}))],
  // exploration.js resolveEncounter: at most one pending road encounter. No deadline.
  ['road-encounter', 'Daily life', (w, id) => {
    const e = w.exploration?.encounters?.[id];
    return e ? [{key: String(e.day) + ':' + e.place, kind: 'encounter:' + e.kind, title: 'A meeting on the road', who: e.contact ?? null, dueDay: null, target: {}}] : [];
  }],
  // upbringing.js dutyChoice: a child's pending guardian duty. No deadline.
  ['guardian-duty', 'Life', (w, id) => {
    const d = w.actors?.[id]?.duty;
    return d?.status === 'pending' ? [{key: String(d.day), kind: 'guardian-duty:' + d.kind, title: 'Guardian duty: ' + pretty(d.kind), who: d.guardianId, dueDay: null, target: {}}] : [];
  }],
];

// The counterparty, or null when they may not be named to this viewer.
function nameable(w, hidden, viewerId, who) {
  const a = who ? w.actors?.[who] : null;
  if (!a || who === viewerId || hidden.has(who) || isMinor(w, a)) return null;
  return {id: a.id, name: a.name};
}

export function decisionInbox(w, viewerId) {
  const me = w?.actors?.[viewerId];
  if (!me) throw Error('unknown character');
  const hidden = hiddenHeirs(w, viewerId), items = [], sources = {};
  for (const [source, page, list] of SOURCES) {
    let raw = [];
    try { raw = list(w, viewerId); } catch { raw = []; } // a malformed source record never breaks the whole inbox
    sources[source] = raw.length;
    for (const r of raw) {
      const dueDay = Number.isFinite(r.dueDay) ? r.dueDay : null;
      items.push({id: source + ':' + r.key, source, kind: r.kind, title: r.title, who: nameable(w, hidden, viewerId, r.who),
        dueDay, daysLeft: dueDay == null ? null : dueDay - w.day, urgency: urgencyFor(w.day, dueDay), link: {page: r.page ?? page, target: r.target ?? {}}});
    }
  }
  items.sort((a, b) => URGENCY[b.urgency] - URGENCY[a.urgency] || (a.dueDay ?? Infinity) - (b.dueDay ?? Infinity) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const next = items.find(i => i.dueDay != null);
  return {day: w.day, count: items.length, urgent: items.filter(i => i.urgency === 'urgent').length, nextDueDay: next?.dueDay ?? null, items, sources};
}
