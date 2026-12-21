// Correspondence: templated letters carried by courier along the real travel network.
//  - No player free text: only canonical templates and enumerated choices (free text stays locked
//    until age assurance is verified). Any free-text field in a request is refused.
//  - Delay: days from planRoute (travel-network.js) between sender and recipient, at mounted-courier
//    pace (COURIER_PACE of foot time, at least 1 day). Fallback without a road: region hops x 3.
//  - Interception only for real simulation reasons along the planned route: bandit-infested roads
//    (route risk 'bandits') and borders at war ('hostile-border'). Lost letters leak nothing.
//  - Minors: only family-safe templates, and only between kin. Adult topics never involve minors.
//  - Views: recipients see delivered letters; senders see what they sent and its expected arrival,
//    never whether it was intercepted (that would be concealed information).
import {planRoute, seatOf, journeyPlace} from './travel-network.js';
import {displayName} from './npc-identity.js';
import {hiddenHeirs} from './heir-privacy.js';
import {draw} from './variation.js';
import {society, refuse, isMinor, isCaptive, isAutonomousNpc, adjustTrust, moveGold, kin} from './society-common.js';

export const COURIER_FEE = 1, COURIER_PACE = .6, DAILY_LIMIT = 5, OUTSTANDING_LIMIT = 30;
export const RISK = {bandits: .05, 'hostile-border': .15};

// Template choices are closed lists. familySafe templates may pass between kin when one is a minor.
export const TEMPLATES = {
  greeting: {familySafe: true, choices: {tone: ['warm', 'formal']}},
  news: {familySafe: true, choices: {tone: ['warm', 'formal'], topic: ['health', 'harvest', 'weather', 'travels', 'family', 'trade']}},
  gratitude: {familySafe: true, choices: {tone: ['warm', 'formal'], for: ['hospitality', 'gift', 'counsel', 'aid']}},
  condolence: {familySafe: true, choices: {tone: ['warm', 'formal']}},
  alliance: {familySafe: false, choices: {tone: ['formal', 'urgent'], terms: ['friendship', 'mutual defence', 'trade accord']}},
  aid: {familySafe: false, choices: {tone: ['formal', 'urgent'], resource: ['food', 'gold', 'soldiers', 'counsel'], scale: ['modest', 'considerable']}},
  reply: {familySafe: true, choices: {answer: ['thanks', 'accept', 'decline', 'consider']}}
};
const TOPIC = {health: 'my health and that of my household', harvest: 'the harvest in our lands', weather: 'the weather we have endured', travels: 'my recent travels', family: 'our family', trade: 'the state of trade'};

export function renderLetter(t, choices, fromName, toName, placeName) {
  const formal = choices.tone === 'formal' || choices.tone === 'urgent';
  const open = formal ? `To ${toName}, greetings from ${fromName}.` : `Dear ${toName},`;
  const close = formal ? `Sealed by ${fromName}${placeName ? ' at ' + placeName : ''}.` : `With affection, ${fromName}`;
  const body = {
    greeting: () => formal ? 'I write to pay my respects and to wish your house good fortune.' : 'I think of you often and hope this finds you well.',
    news: () => `I send word of ${TOPIC[choices.topic]}. All is as well as can be expected, and I will tell you more when we meet.`,
    gratitude: () => `Please accept my thanks for your ${choices.for}. It will not be forgotten.`,
    condolence: () => 'I was grieved to hear of your loss. You and your family are in my thoughts and prayers.',
    alliance: () => `I propose that our houses enter into ${choices.terms}. ${choices.tone === 'urgent' ? 'Times are pressing; I ask for your answer soon.' : 'I await your considered reply.'}`,
    aid: () => `I must ask for ${choices.scale} aid in ${choices.resource}. ${choices.tone === 'urgent' ? 'Our need is urgent.' : 'Any help would be remembered.'}`,
    reply: () => ({thanks: 'Thank you for your letter.', accept: 'I accept what you propose, and will see it done in person.', decline: 'I regret that I must decline.', consider: 'I will consider your words carefully.'})[choices.answer]
  }[t]();
  return [open, body, close];
}

// seatOf would create geography on a world without it, so only consult it when geography exists.
// Seats are cached with the day's routes (seatOf scans every place).
function locationOf(w, a) {
  // a traveller is reached (and writes from) where they are on the road today (lane #23)
  const j = w.exploration?.journeys?.[a.id], onRoad = j && w.geography?.places ? journeyPlace(w, j) : null;
  if (onRoad) return onRoad;
  const here = w.exploration?.locations?.[a.id];
  if (here) return here;
  if (!w.geography?.places) return a.regionId;
  const c = dayCache(w);
  if (!c.seats.has(a.regionId)) c.seats.set(a.regionId, seatOf(w, a.regionId));
  return c.seats.get(a.regionId);
}
function hops(w, from, to) {
  if (from === to) return 0;
  const seen = new Set([from]); let frontier = [from], n = 0;
  while (frontier.length && n < 12) { n++; const next = []; for (const r of frontier) for (const x of w.regions[r]?.neighbors ?? []) { if (x === to) return n; if (!seen.has(x)) { seen.add(x); next.push(x); } } frontier = next; }
  return 6;
}
// Route cache keyed by world object and day: planRoute is deterministic for a given day's weather.
const cache = new WeakMap();
function dayCache(w) { let c = cache.get(w); if (!c || c.day !== w.day) cache.set(w, c = {day: w.day, routes: new Map(), seats: new Map()}); return c; }
export function courierRoute(w, a, b) {
  const from = locationOf(w, a), to = locationOf(w, b), c = dayCache(w);
  const k = from + '>' + to;
  if (!c.routes.has(k)) {
    let route = null;
    try { route = w.geography?.places ? planRoute(w, from, to, {mode: 'foot'}) : null; } catch { route = null; }
    c.routes.set(k, route ? {days: Math.max(1, Math.ceil(route.days * COURIER_PACE)), risks: (route.risks ?? []).map(r => r.kind).filter(k => RISK[k]), via: 'road'}
      : {days: Math.max(1, hops(w, a.regionId, b.regionId) * 3), risks: [], via: 'messenger'});
  }
  return c.routes.get(k);
}

const blocked = (w, a, b) => { const x = w.accounts?.[a.accountId], y = w.accounts?.[b.accountId]; return !!(x && y && (x.blocked?.includes(y.id) || y.blocked?.includes(x.id))); };

export function letterEligibility(w, id, body = {}) {
  const a = w.actors[id], b = w.actors[body.to], t = TEMPLATES[body.template];
  const reasons = [], add = (code, text) => reasons.push({code, text});
  for (const k of ['text', 'body', 'message', 'content', 'note', 'subject']) if (k in body) add('free-text', 'Letters use set forms only; free text is locked until age assurance is verified');
  if (!a?.alive) add('unavailable', 'You cannot write at present');
  if (!b?.alive || hiddenHeirs(w, id).has(body.to) || body.to === id) { add('recipient', 'No such recipient can be reached'); return reasons; }
  if (!t) { add('template', 'Choose a letter form'); return reasons; }
  for (const [k, list] of Object.entries(t.choices)) if (!list.includes(body.choices?.[k])) add('choice', `Choose a ${k}: ${list.join(', ')}`);
  for (const k of Object.keys(body.choices ?? {})) if (!t.choices[k]) add('choice', 'Unknown letter option');
  if (isCaptive(w, id)) add('captive', 'Captives cannot send letters');
  const minor = isMinor(w, a) || isMinor(w, b);
  if (minor && !t.familySafe) add('minor', 'This kind of letter cannot be sent to or from a minor');
  if (minor && !kin(w, a, b)) add('minor', 'Letters involving minors may only pass between family');
  if (body.template === 'reply') {
    const orig = society(w).correspondence.letters[body.replyTo];
    if (!orig || orig.to !== id || orig.from !== b.id || orig.status !== 'delivered' || orig.replied) add('reply', 'Reply to a letter you have received');
  }
  if (blocked(w, a, b)) add('blocked', 'That person is not accepting letters');
  const s = society(w).correspondence, sent = s.sent[id];
  if (sent?.day === w.day && sent.count >= DAILY_LIMIT) add('limit', `You may send ${DAILY_LIMIT} letters a day`);
  if (Object.values(s.letters).filter(l => l.from === id && l.status === 'transit').length >= OUTSTANDING_LIMIT) add('limit', 'Too many of your letters are already on the road');
  if ((a.gold ?? 0) < COURIER_FEE) add('funds', `A courier costs ${COURIER_FEE} gold`);
  return reasons;
}

export function sendLetter(w, id, body = {}) {
  const reasons = letterEligibility(w, id, body);
  if (reasons.length) refuse(reasons[0].code, reasons[0].text);
  const a = w.actors[id], b = w.actors[body.to], s = society(w).correspondence;
  const route = courierRoute(w, a, b);
  const r = w.regions[a.regionId];
  if (r && Number.isFinite(r.treasury)) moveGold(w, 'actor:' + id, 'region:' + r.id, COURIER_FEE, 'courier');
  else refuse('funds', 'No courier service here');
  const choices = Object.fromEntries(Object.keys(TEMPLATES[body.template].choices).map(k => [k, body.choices[k]]));
  const k = String(++s.serial);
  const place = w.geography?.places?.[locationOf(w, a)]?.name ?? null;
  s.letters[k] = {id: k, from: id, to: b.id, template: body.template, choices, replyTo: body.template === 'reply' ? body.replyTo : null,
    sent: w.day, due: w.day + route.days, risks: route.risks, via: route.via, place, status: 'transit'};
  if (body.template === 'reply') s.letters[body.replyTo].replied = true;
  s.sent[id] = s.sent[id]?.day === w.day ? {day: w.day, count: s.sent[id].count + 1} : {day: w.day, count: 1};
  return {id: k, due: s.letters[k].due, days: route.days};
}

export function correspondenceAction(w, id, body = {}) {
  if (body.action === 'send') { const {action, ...rest} = body; return sendLetter(w, id, rest); }
  if (body.action === 'read') {
    const l = society(w).correspondence.letters[body.letter];
    if (!l || l.to !== id || l.status !== 'delivered') refuse('authority', 'Letter unavailable');
    l.read = true; return {read: true};
  }
  if (body.action === 'archive') {
    const l = society(w).correspondence.letters[body.letter];
    if (!l || l.to !== id || l.status !== 'delivered') refuse('authority', 'Letter unavailable');
    l.archived = true; return {archived: true};
  }
  refuse('action', 'Unknown correspondence action');
}

export function correspondenceTick(w, secret = w.seed ?? 'iron-oath') {
  const s = society(w).correspondence;
  if (s.lastDay === w.day) return;
  s.lastDay = w.day;
  for (const l of Object.values(s.letters)) {
    if (l.status !== 'transit') { if (w.day - (l.closed ?? l.sent) > 365 && (l.status !== 'delivered' || l.archived)) delete s.letters[l.id]; continue; }
    if (l.due > w.day) continue;
    const to = w.actors[l.to];
    const chance = 1 - l.risks.reduce((p, k) => p * (1 - (RISK[k] ?? 0)), 1);
    if (chance > 0 && draw(secret, 'letter', l.id, 'intercept') < chance) { l.status = 'lost'; l.closed = w.day; continue; }
    if (!to?.alive) { l.status = 'undeliverable'; l.closed = w.day; continue; }
    l.status = 'delivered'; l.delivered = w.day; l.closed = w.day;
    adjustTrust(w, l.to, l.from, 1);
    if (isAutonomousNpc(to) && l.template !== 'reply' && w.actors[l.from]?.alive) npcReply(w, to, l, secret);
  }
  if (w.day % 7 === 0) autonomousLetters(w, secret);
}

function npcReply(w, npc, l, secret) {
  const answer = ['alliance', 'aid'].includes(l.template) ? 'consider' : 'thanks';
  if (draw(secret, l.id, 'reply') >= .6) return;
  try { sendLetter(w, npc.id, {to: l.from, template: 'reply', replyTo: l.id, choices: {answer}}); } catch {}
}

// Weekly, bounded (at most 60 letters): NPCs write news to a spouse or parent, or a friend, living in
// another region; NPC nobles (rank >= 3) keep up formal courtly greetings with a noble of another realm.
function autonomousLetters(w, secret) {
  let n = 0;
  const nobles = {};
  for (const a of Object.values(w.actors)) if (isAutonomousNpc(a) && a.alive && !isMinor(w, a) && (a.rank ?? 0) >= 3) (nobles[a.regionId] ??= []).push(a);
  const regions = Object.keys(nobles).sort();
  for (const a of Object.values(w.actors)) {
    if (n >= 60) break;
    if (!isAutonomousNpc(a) || !a.alive || isMinor(w, a) || (a.gold ?? 0) < 20) continue;
    if (draw(secret, a.id, w.day, 'write-home') >= .01) continue;
    const friends = Object.entries(a.relationships ?? {}).filter(([, r]) => r.bond === 'friend').map(([id]) => id);
    const family = [a.spouse, ...(a.parentIds ?? []), ...friends].map(x => w.actors[x]).filter(b => b?.alive && b.regionId !== a.regionId);
    let b = family[0], letter;
    if (b) { const topic = TEMPLATES.news.choices.topic[Math.floor(draw(secret, a.id, w.day, 'topic') * 6)]; letter = {to: b.id, template: 'news', choices: {tone: 'warm', topic}}; }
    else if ((a.rank ?? 0) >= 3 && regions.length > 1) {
      const others = regions.filter(r => r !== a.regionId), r = others[Math.floor(draw(secret, a.id, w.day, 'court-region') * others.length)];
      b = nobles[r][Math.floor(draw(secret, a.id, w.day, 'court-peer') * nobles[r].length)];
      letter = {to: b.id, template: 'greeting', choices: {tone: 'formal'}};
    }
    if (!letter) continue;
    try { sendLetter(w, a.id, letter); n++; } catch {}
  }
}

export function correspondenceView(w, id) {
  const s = society(w).correspondence, name = x => displayName(w, w.actors[x]) ?? 'Unknown';
  const hidden = hiddenHeirs(w, id);
  const inbox = Object.values(s.letters).filter(l => l.to === id && l.status === 'delivered' && !l.archived && !hidden.has(l.from))
    .sort((x, y) => y.delivered - x.delivered).slice(0, 50)
    .map(l => ({id: l.id, from: l.from, fromName: name(l.from), template: l.template, sent: l.sent, delivered: l.delivered, read: !!l.read, replied: !!l.replied,
      lines: renderLetter(l.template, l.choices, name(l.from), name(l.to), l.place)}));
  const outbox = Object.values(s.letters).filter(l => l.from === id && !hidden.has(l.to)).sort((x, y) => y.sent - x.sent).slice(0, 50)
    .map(l => ({id: l.id, to: l.to, toName: name(l.to), template: l.template, sent: l.sent, expected: l.due, status: l.due > w.day ? 'on the road' : 'should have arrived'}));
  return {inbox, outbox, templates: Object.fromEntries(Object.entries(TEMPLATES).map(([k, t]) => [k, {familySafe: t.familySafe, choices: t.choices}])), fee: COURIER_FEE};
}
