// Compositional dialogue grammar (lane #22, owner canon C, 2026-12-20). Everything is authored and
// deterministic: no runtime AI, no generated text. An utterance is a sequence of SLOTS (greeting, memory,
// observation, work, local matters, news, closer). Each slot has a bank of CLAUSES; a clause is guarded by real
// state and is a sequence of PARTS, each an interchangeable authored phrase. Holes ({place}, {weather}, ...)
// are filled only from the context, which social-memory.js builds from the world; a clause whose guard fails
// or whose hole has no real value cannot be chosen, so the grammar never states anything that is not so.
//
// Variety: a seeded pick (speaker, listener, day, meeting, slot) among the eligible clauses and phrases.
// Suppression: the fragments a speaker said recently and the fragments a listener heard recently are skipped
// while an alternative exists (memory rings, see SAID and HEARD).
// Measurement: enumerateSlots(ctx) lists every distinct string each slot can produce in that context;
// scripts/dialogue-variety.mjs counts reachable distinct outputs over contexts from real simulations.
import {createHash} from 'node:crypto';

export const SAID = 64, HEARD = 160;   // ring sizes: fingerprints of lines a speaker said / a listener heard
// A line's fingerprint: a short hash of its text (so the rings stay small in saves).
export const fingerprint = text => h32(text).toString(36);
const h32 = s => createHash('sha256').update(s).digest().readUInt32BE(0);

// ---------- authored banks ----------
const INTERJECTION = {
  warm: ['Ah', 'Oh', 'Well now', 'Look at that'],
  measured: ['Well', 'So', 'Now then', 'Ah'],
  reserved: ['Hm', 'Oh', 'Ah', 'Well'],
  formal: ['Ah', 'Indeed', 'Well', 'So'],
  direct: ['Right', 'So', 'Well', 'Hm'],
};
// greeting cores by register, first meeting or again; {address} is how they address you
const GREET = {
  subject: {
    first: ['an honour to stand before you, {address}', 'I did not think to see you in person, {address}', 'you honour this place, {address}', 'welcome among your people, {address}', 'how may I serve you, {address}?'],
    again: ['good to see you among us again, {address}', 'you are back with us, {address}', 'welcome back, {address}', 'we are glad of your return, {address}', 'at your service again, {address}'],
    guarded: ['{address}', 'you have my attention, {address}', 'I am listening, {address}', 'what is it you need, {address}?', 'you called for me, {address}?', 'I am here, {address}'],
  },
  liege: {
    first: ['so you are one of mine, {address}', 'I know your name, {address}; now I know your face', 'well met, {address}; you are welcome at my door'],
    again: ['good to see you, {address}', 'you keep your oath and your visits, {address}', 'back again, {address}; good'],
    guarded: ['{address}', 'speak, {address}', 'you wished a word, {address}?'],
  },
  'fellow-noble': {
    first: ['well met, {address}', 'I have heard your name, {address}', 'a pleasure, {address}, and overdue'],
    again: ['good to see you again, {address}', 'our paths cross once more, {address}', 'you are looking well, {address}'],
    guarded: ['{address}', 'a word, {address}?', 'you have my ear, {address}'],
  },
  citizen: {
    first: ['good day to you, {address}', 'I have not seen you about before, {address}', 'well met, {address}', 'a new face, {address}; welcome'],
    again: ['good to see you again, {address}', 'there you are, {address}', 'back again, {address}?', 'it does me good to see you, {address}'],
    guarded: ['say what you came to say, {address}', 'what do you want, {address}?', 'be brief, {address}; there is work waiting', 'I do not know you well, {address}', 'you again, {address}', 'I have a moment, {address}, no more', 'go on then, {address}'],
  },
  foreign: {
    first: ['greetings, {address}', 'you are not from these parts, {address}', 'welcome to {realm}, {address}'],
    again: ['you are still in {realm}, {address}?', 'good to see you again, {address}', 'back again, {address}'],
    guarded: ['what brings you here, {address}?', 'state your business, {address}', 'I am listening, {address}', 'you are still about, {address}', 'what is it now, {address}?'],
  },
  'foreign-lord': {
    first: ['you are welcome in {realm}, {address}', 'an unexpected visitor, {address}', 'greetings, {address}'],
    again: ['you return to {realm}, {address}', 'we meet again, {address}', 'welcome back, {address}'],
    guarded: ['you have a moment, {address}', 'say your piece, {address}', 'what is it, {address}?'],
  },
};
const ADDRESS = {
  subject: c => c.address === 'Your Grace' ? ['Your Grace'] : ['my liege', 'your honour'],
  liege: c => [c.listenerFirst, 'my faithful one'].filter(Boolean),
  'fellow-noble': c => ['cousin', c.listenerFirst].filter(Boolean),
  citizen: c => c.deference >= 62 ? ['your honour'] : c.trust >= 45 ? ['friend', 'neighbour'] : ['neighbour'],
  foreign: c => c.first ? ['traveller', 'stranger'] : ['traveller'],
  'foreign-lord': c => c.address === 'my peer from abroad' ? ['honoured guest', 'my guest'] : ['traveller', 'stranger'],
};
const WEATHER = {
  clear: {now: ['the sky is clear', 'it is a fair day', 'the sun has been kind', 'there is not a cloud about'], tail: ['for once', 'and long may it last', 'and the roads are dry', 'which is a mercy']},
  rain: {now: ['the rain keeps on', 'it has not stopped raining', 'everything is wet through', 'the rain is coming in sideways'], tail: ['and the lanes are mud', 'and the roof is leaking again', 'and nobody is dry', 'and the river is up']},
  fog: {now: ['the fog is thick', 'you cannot see the end of the street in this fog', 'the fog came in at dawn', 'a grey fog sits over everything'], tail: ['and carts go slow', 'and voices carry strangely', 'and folk keep to their doors', 'and the watch is uneasy']},
  snow: {now: ['the snow is deep', 'snow again', 'it has snowed since morning', 'the snow is piling at the doors'], tail: ['and firewood is dear', 'and the roads are closing', 'and the children are wild for it', 'and the cattle are kept in']},
  storm: {now: ['the storm is fierce', 'the wind is howling', 'this storm will not blow itself out', 'the thunder has not stopped'], tail: ['and slates came down', 'and trees are down on the road', 'and the boats stayed in', 'and nobody slept']},
  drought: {now: ['no rain for weeks', 'the ground is cracked dry', 'the wells are low', 'the heat will not break'], tail: ['and the crops are suffering', 'and water is rationed', 'and tempers are short', 'and the streams are dust']},
};
const SALUTE = {night: ['You are up late', 'A late hour for visiting'], dawn: ['You are up early', 'Early to be about'], morning: ['Good morning', 'Morning'], midday: ['Good day', 'Midday already'], afternoon: ['Good afternoon', 'Afternoon'], evening: ['Good evening', 'Evening']};
const INDOORS = ['Out there', 'Outside', 'Beyond these walls'];
const SEASON = {spring: ['now spring is here', 'with spring come at last', 'this spring'], summer: ['this summer', 'in the long summer days', 'with summer upon us'], autumn: ['this autumn', 'with the leaves turning', 'now autumn has come'], winter: ['this winter', 'in the dark of winter', 'with winter upon us']};
const PHASE = {night: ['at this hour', 'this late at night'], dawn: ['at first light', 'this early'], morning: ['this morning', 'all morning'], midday: ['at midday', 'with the sun high'], afternoon: ['this afternoon', 'all afternoon'], evening: ['this evening', 'as the light goes']};
const WORK = {
  artisan: ['my bench is full of orders', 'the workshop has been busy', 'I have been at my craft since dawn', 'there is always something to mend or make'],
  merchant: ['trade keeps me on my feet', 'I have been counting stock all day', 'the market has its moods', 'buyers have been haggling hard'],
  soldier: ['the watch rota keeps me busy', 'drill in the yard every morning', 'my captain keeps us sharp', 'I have been on the walls'],
  swordsman: ['I have been at the practice yard', 'my blade needs more work than I do', 'sparring every morning keeps me honest'],
  farmer: ['the fields want all my hours', 'I have been out with the plough', 'the beasts need tending day and night', 'it is a hard season on the land'],
  household: ['the household keeps me running', 'there is always a fire to lay or a table to set', 'I serve in the household and it never stops'],
  physician: ['I have had patients since dawn', 'there is fever about and I am needed', 'my herbs are running low'],
  scholar: ['my books keep me late', 'I have been copying a text all week', 'there is always another page to read'],
  explorer: ['I am only back from the roads', 'my maps need redrawing', 'the next journey is already calling'],
};
const WORK_GENERIC = ['work as a {profession} keeps me busy', 'the {profession}’s life is not an easy one', 'I make my living as a {profession}'];
const TRADE = {war: ['and the war has made everything dearer', 'though the war takes the best customers', 'and with the war on, nobody plans far ahead'], poor: ['and the harvest looks thin', 'though the harvest is poor this year', 'and folk are tightening their belts'], good: ['and trade is steady', 'and there is honest coin about', 'and I cannot complain'], plain: ['as ever', 'and that is how I like it', 'and the days run together']};
const LOCAL = {
  angry: {lead: ['People are angry here', 'There is real anger in {realm}', 'Tempers are high'], tail: ['and I do not blame them', 'and someone will have to answer for it', 'and it frightens me a little']},
  restless: {lead: ['Folk are restless', 'There is grumbling in the streets', 'People are uneasy'], tail: ['and it could go either way', 'and the taxes do not help', 'and nobody is sure who to trust']},
  uneasy: {lead: ['Things are a little tense', 'There is some muttering about', 'Not everyone is content'], tail: ['but it is nothing new', 'but it will pass', 'but folk mostly mind their own']},
  calm: {lead: ['It has been peaceful here', 'Things are quiet in {realm}', 'We have had a calm spell'], tail: ['and I am grateful for it', 'and long may it last', 'touch wood']},
};
const WAR = {lead: ['Everyone speaks of the war', 'There are soldiers on every road', 'The war is all anyone talks about'], tail: ['and I pray it stays far from here', 'and prices will rise again', 'and I worry for the young ones']};
const BANDITS = {lead: ['There have been robberies on the roads', 'Bandits have been seen near {place}', 'Travellers come in with stories of outlaws'], tail: ['so keep to company', 'so do not travel at night', 'and the watch is stretched thin']};
const FOOD = {shortage: {lead: ['Bread is short', 'The granaries are low', 'There is not enough grain to go round'], tail: ['and the price climbs every week', 'and some families go hungry', 'and people are hoarding']}, plenty: {lead: ['There is plenty to eat this year', 'The granaries are full', 'Food is cheap enough'], tail: ['thank the heavens', 'for once', 'and the children are fat on it']}};
const PLACE = {
  tavern: ['The ale here is honest, at least', 'You hear everything in a place like this', 'The landlord keeps a good fire', 'Half the town passes through this room'],
  religious: ['The bells will ring for prayers soon', 'The brothers keep a quiet house', 'The guest house will feed you if you ask', 'There is peace in these walls'],
  fortress: ['The keep is busy today', 'The garrison is restless', 'The walls have seen worse', 'You can hear the drill from the yard'],
  city: ['The city never sleeps', 'The streets of {place} are crowded today', 'There is always noise in {place}'],
  village: ['Not much happens in {place}', 'Everyone knows everyone in {place}', 'We are a small place, {place}'],
  fiefdom: ['The estate keeps us all busy', 'The lord’s land needs many hands'],
};
const ALLEGIANCE = ['I am sworn to {lord}', 'I hold my oath to {lord}', '{lord} is my lord'];
const ALLEGIANCE_TAIL = ['and I keep it', 'and that is no small thing', 'for what it is worth'];
const MEMORY = {
  recent: ['We spoke only {when}', 'It was {when} we last talked', 'You were here {when} as well', 'I remember our talk {when}', 'You came by {when} too'],
  apart: ['It has been {when} since we spoke', 'I have not seen you for {when}'],
  place: ['last time it was in {lastPlace}', 'we talked in {lastPlace}, as I recall'],
};
// Canon D: they bring up, themselves, something you told them (conversation-bonds.js recallFor); kinds and
// places only, never names.
const RECALL = {
  birth: ['How is the little one doing?', 'Is all well with the new child in your family?', 'I have been wondering how the new child fares'],
  marriage: ['How is married life in your family?', 'I hope the marriage you told me of is a happy one'],
  'coming-of-age': ['Your family must be proud of the one who came of age', 'I hope your newly grown kin are finding their way'],
  death: ['I have thought of your loss since you told me', 'Are you bearing it any better, the loss you spoke of?', 'How are you keeping, after your loss?'],
  history: ['Did you ever go back to {factPlace}?', 'I still think about your journey to {factPlace}'],
  achievement: ['I have not forgotten your success: {factTitle}', 'That was well done, {factTitle}'],
};
const NEWS = {birth: 'A child was born in my family', death: 'There was a death in my family', marriage: 'There was a marriage in my family', 'coming-of-age': 'Someone in my family came of age', research: 'I spent some days studying', lodging: 'I rested at an inn on the road', meal: 'I stopped for a meal on my travels', journey: 'I have been travelling'};
const NEWS_LEAD = ['Since we last met', 'You may not have heard', 'I should tell you'];
const CURIOUS = ['And you? What news do you carry?', 'Tell me, what is happening where you have been?', 'What brings you this way?', 'Have you heard anything on the road?'];
const CLOSE = {
  warm: ['Come and find me again soon', 'Take care of yourself', 'Do come back', 'It was good to talk'],
  measured: ['Until next time', 'Go well', 'We will speak again', 'Mind how you go'],
  reserved: ['Well. I should get on', 'That is all I have to say', 'I will leave you to it', 'Good day'],
  formal: ['I bid you good day', 'Go with good fortune', 'My regards to your house', 'I wish you well'],
  direct: ['Right, back to work', 'That is enough talk for now', 'I have things to do', 'Off you go then'],
};
const CLOSE_TIER = {official: ['I am at your service', 'Send for me if I am needed', 'Your word is enough'], guarded: ['That will do for now', 'We will see', 'Perhaps another time']};

// ---------- clauses ----------
// A clause: {id, parts: [[...], ...], end}. A part is a list of alternatives; strings may hold {holes}.
const greetingClauses = c => {
  const reg = GREET[c.register] ?? GREET.citizen, which = c.tier === 'guarded' ? 'guarded' : c.first ? 'first' : 'again';
  const out = [{id: 'greet.' + which, parts: [INTERJECTION[c.style] ?? INTERJECTION.measured, reg[which]], join: ', ', end: c => /\?$/.test(c) ? '' : '.'}];
  out.push({id: 'greet.bare.' + which, parts: [reg[which]], cap: true, end: s => /\?$/.test(s) ? '' : '.'});
  // the hour of the day greets too (npc-schedule.js phase), so a regular visitor is not met by the same words
  if (SALUTE[c.phase]) out.push({id: 'greet.hour.' + which, parts: [SALUTE[c.phase], reg[which]], join: ', ', end: s => /\?$/.test(s) ? '' : '.'});
  return out;
};
const memoryClauses = c => {
  if (c.first || c.daysSince == null) return [];
  const when = c.daysSince <= 1 ? ['yesterday'] : c.daysSince <= 7 ? ['a few days ago', 'only days ago'] : null;
  const apart = c.daysSince > 7 ? (c.daysSince <= 30 ? ['some weeks', 'a good few weeks'] : c.daysSince <= 120 ? ['months', 'a season or more'] : ['a long while', 'an age']) : null;
  const out = [];
  if (when) out.push({id: 'mem.recent', parts: [MEMORY.recent.map(s => s.replace('{when}', '§'))], fill: {'§': when}});
  if (apart) out.push({id: 'mem.apart', parts: [MEMORY.apart.map(s => s.replace('{when}', '§'))], fill: {'§': apart}});
  if (c.lastPlace && c.lastPlace !== c.placeName) for (const x of out.slice()) out.push({...x, id: x.id + '.place', parts: [...x.parts, MEMORY.place], join: '; '});
  return out;
};
const observationClauses = c => {
  const W = WEATHER[c.weather];
  if (!W) return [];
  const indoors = c.where === 'tavern' || c.where === 'religious';
  return [
    {id: 'obs.weather', parts: indoors ? [INDOORS, W.now, W.tail] : [W.now, W.tail], join: indoors ? [' ', ' '] : ' '},
    {id: 'obs.season', parts: indoors ? [INDOORS, W.now, SEASON[c.season] ?? []] : [W.now, SEASON[c.season] ?? []], join: indoors ? [' ', ', '] : ', '},
    {id: 'obs.phase', parts: [PHASE[c.phase] ?? [], W.now], join: ', '},
  ].filter(x => x.parts.every(p => p.length));
};
const workClauses = c => {
  if (!c.profession) return [];
  const own = WORK[c.profession], trade = c.war ? TRADE.war : c.harvestPoor ? TRADE.poor : c.trade === 'good' ? TRADE.good : TRADE.plain;
  return [{id: 'work.' + (own ? c.profession : 'generic'), parts: [own ?? WORK_GENERIC, trade], join: ', '}];
};
const localClauses = c => {
  const out = [];
  const band = c.unrest >= 70 ? 'angry' : c.unrest >= 50 ? 'restless' : c.unrest >= 20 ? 'uneasy' : 'calm';
  out.push({id: 'local.unrest.' + band, parts: [LOCAL[band].lead, LOCAL[band].tail], join: ', '});
  if (c.war) out.push({id: 'local.war', parts: [WAR.lead, WAR.tail], join: ', '});
  if (c.bandits) out.push({id: 'local.bandits', parts: [BANDITS.lead, BANDITS.tail], join: ', '});
  if (c.food) out.push({id: 'local.food.' + c.food, parts: [FOOD[c.food].lead, FOOD[c.food].tail], join: ', '});
  if (PLACE[c.where]) out.push({id: 'local.place.' + c.where, parts: [PLACE[c.where]]});
  if (c.lord && c.tier !== 'guarded') out.push({id: 'local.oath', parts: [ALLEGIANCE, ALLEGIANCE_TAIL], join: ', '});
  return out;
};
const recallClauses = c => {
  const r = c.recall; if (!r) return [];
  const bank = RECALL[r.kind === 'history' ? 'history' : r.kind === 'achievement' ? 'achievement' : r.type];
  return bank ? [{id: 'recall.' + (r.kind === 'history' || r.kind === 'achievement' ? r.kind : r.type), parts: [bank]}] : [];
};
const newsClauses = c => (c.news ?? []).slice(0, 2).map((e, i) => ({id: 'news.' + i, parts: [NEWS_LEAD, [(NEWS[e.type] ?? 'I have news of ' + String(e.type).replaceAll('-', ' ')) + ' (day ' + e.day + ')']], join: ': '}));
const closerClauses = c => {
  const out = [{id: 'close.' + c.style, parts: [CLOSE[c.style] ?? CLOSE.measured]}];
  if (CLOSE_TIER[c.tier]) out.push({id: 'close.' + c.tier, parts: [CLOSE_TIER[c.tier]]});
  if (c.curious && !(c.news ?? []).length) out.push({id: 'close.curious', parts: [CURIOUS], end: ''});
  return out;
};
// Slot order and whether a slot may be left out (deterministic coin) when its guard allows it.
export const SLOTS = [
  {id: 'greeting', clauses: greetingClauses, optional: false},
  {id: 'memory', clauses: memoryClauses, optional: true},
  {id: 'recall', clauses: recallClauses, optional: false},
  {id: 'observation', clauses: observationClauses, optional: true},
  {id: 'work', clauses: workClauses, optional: true},
  {id: 'local', clauses: localClauses, optional: true},
  {id: 'news', clauses: newsClauses, optional: false, all: true},
  {id: 'closer', clauses: closerClauses, optional: true},
];

// ---------- rendering ----------
function holes(c) {
  return {address: null, realm: c.realm, place: c.placeName, lord: c.lord, profession: c.profession ? c.profession.replaceAll('_', ' ') : null, lastPlace: c.lastPlace, factPlace: c.recall?.place ?? null, factTitle: c.recall?.title ?? null};
}
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
function fill(s, H) {
  let ok = true;
  const out = s.replace(/\{(\w+)\}/g, (_, k) => { const v = H[k]; if (v == null || v === '') ok = false; return v ?? ''; });
  return ok ? out : null;
}
// Every alternative of a clause as {key, text}; key = clause id plus the chosen indices (the fragment id).
function expand(clause, c) {
  const H = holes(c), lists = clause.parts.map(p => p.flatMap((s, i) => {
    if (clause.fill) { const k = Object.keys(clause.fill).find(k => s.includes(k)); if (k) return clause.fill[k].map((v, j) => [i + '.' + j, s.replace(k, v)]); }
    if (s.includes('{address}')) return (ADDRESS[c.register] ?? ADDRESS.citizen)(c).map((a, j) => [i + '.' + j, s.replaceAll('{address}', a)]);
    return [[String(i), s]];
  }).map(([k, s]) => [k, fill(s, H)]).filter(([, s]) => s != null));
  if (lists.some(l => !l.length)) return [];
  let acc = [{key: clause.id, parts: []}];
  for (const l of lists) acc = acc.flatMap(x => l.map(([k, s]) => ({key: x.key + ':' + k, parts: [...x.parts, s]})));
  // no stutter: an interjection is never followed by the same word ("Well, well met")
  acc = acc.filter(x => !(x.parts.length > 1 && x.parts[1].toLowerCase().startsWith(x.parts[0].toLowerCase().split(' ').at(-1))));
  return acc.map(x => ({key: x.key, text: render(clause, x.parts)}));
}
function render(clause, parts) {
  const joins = Array.isArray(clause.join) ? clause.join : null;
  let s = parts.reduce((t, p, i) => i === 0 ? p : t + (joins ? joins[i - 1] : clause.join ?? ' ') + p, '');
  s = cap(s);
  const end = typeof clause.end === 'function' ? clause.end(s) : clause.end ?? (/[.?!]$/.test(s) ? '' : '.');
  return s + end;
}
// Measurement: the distinct strings each slot can produce in this context ('' when the slot may be left out).
export function enumerateSlots(c) {
  return SLOTS.map(slot => {
    const set = new Set(), cl = slot.clauses(c);
    if (slot.all) { // every news item is said: one combined line set (deterministic)
      set.add(cl.map(x => expand(x, c).map(e => e.text).join(' | ')).join(' || '));
      return {id: slot.id, strings: set};
    }
    for (const x of cl) for (const e of expand(x, c)) set.add(e.text);
    if (slot.optional || !set.size) set.add('');
    return {id: slot.id, strings: set};
  });
}
// The dialogue: lines 'Name: text'. memory = {said: [...], heard: [...]} fingerprints of lines to avoid;
// returns the fingerprints used, for the caller to remember.
export function composeDialogue(c, memory = {}) {
  const said = new Set(memory.said ?? []), heard = new Set(memory.heard ?? []), used = [], lines = [];
  const seed = [c.seed ?? '', c.speaker, c.listener, c.day, c.meeting ?? 0].join(':');
  const coin = (slot, p) => (h32(seed + ':' + slot + ':coin') % 1000) / 1000 < p;
  const keep = {memory: c.daysSince != null && c.daysSince <= 7 ? .35 : .8, observation: c.tier === 'guarded' ? .3 : .65, work: c.tier === 'guarded' ? .3 : .6, local: c.tier === 'guarded' ? .25 : .7, closer: .85};
  for (const slot of SLOTS) {
    const all = slot.clauses(c).flatMap(x => expand(x, c));
    if (!all.length) continue;
    if (slot.all) { for (const e of all) { lines.push(c.name + ': ' + e.text); used.push(fingerprint(e.text)); } continue; }
    if (slot.optional && !coin(slot.id, keep[slot.id] ?? .7)) continue;
    // a seeded order over every eligible fragment; the first one neither said nor heard recently wins
    const start = h32(seed + ':' + slot.id) % all.length, step = (h32(seed + ':' + slot.id + ':step') % all.length) || 1;
    let pick = null;
    for (let i = 0; i < Math.min(all.length, 96) && !pick; i++) { const e = all[(start + i * coprime(step, all.length)) % all.length], f = fingerprint(e.text); if (!said.has(f) && !heard.has(f)) pick = e; }
    // nothing new to say on this: an optional topic is left out rather than repeated; a greeting is still said
    if (!pick && slot.optional) continue;
    pick ??= all[start];
    lines.push(c.name + ': ' + pick.text); used.push(fingerprint(pick.text));
  }
  return {lines, used};
}
function coprime(step, n) { const g = (a, b) => b ? g(b, a % b) : a; let s = step; while (g(s, n) !== 1) s++; return s; }
// Update the rings after an utterance (kept short; stored on the actors by social-memory.js).
export function remember(memory, keys, size) { const out = [...(memory ?? []), ...keys]; return out.slice(-size); }
