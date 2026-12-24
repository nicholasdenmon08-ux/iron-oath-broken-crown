// Two players travelling together. One asks, the other agrees, and only then do both set out: each on their own journey, with their
// own provisions, tolls, soldiers and companions, on the same road and due on the same day. Nobody is moved without agreeing, and
// either may turn back or stop alone, because neither journey owns the other.
import {mountOf, personalTravel, travelPlan} from './exploration.js';
import {whereabouts} from './settlement-view.js';
import {displayName} from './npc-identity.js';
import {inTacticalBattle} from './tactical/encounter.js';
import {relationshipAction} from './relationships.js';
import {playerBout, playerBoutView, boutBlock} from './player-bout.js';
import {missionAction, missionInviteView} from './player-mission.js';
import {houseTitle} from './house-name.js';
import {houseOf} from './appearance.js';
import {migrateItems} from './possessions.js';
import {WARDROBE} from './apparel.js';

const accountOf = (w, id) => Object.entries(w.accounts ?? {}).find(([, a]) => a.actorId === id) ?? null;
const townOf = (w, id) => { const at = whereabouts(w, id); return at.state === 'here' ? at.place?.id ?? null : null; };
const adult = a => a.age >= 18 && !a.provisionalAge;
const need = (ok, why) => { if (!ok) throw Error(why); };

// Why these two cannot set out together now, or null.
function pairBlock(w, id, other) {
  const a = w.actors[id], b = w.actors[other], mine = accountOf(w, id), theirs = accountOf(w, other);
  if (!a?.alive || !b?.alive || id === other || !mine || !theirs || theirs[1].suspended) return 'That player cannot travel with you';
  if (mine[1].blocked?.includes(theirs[0]) || theirs[1].blocked?.includes(mine[0])) return 'That player cannot travel with you';
  if (!adult(a) || !adult(b)) return 'Only adult characters can arrange to travel together';
  const here = townOf(w, id);
  if (!here || townOf(w, other) !== here) return 'You must both be in the same settlement';
  if (inTacticalBattle(w, id) || inTacticalBattle(w, other)) return 'Finish the battle first';
  return null;
}
const live = (w, i) => i && i.day === w.day ? i : null; // an unanswered request lapses with the day
export const inviteFor = (w, id) => live(w, w.travelInvites?.[id]);
const sentBy = (w, id) => Object.entries(w.travelInvites ?? {}).find(([, i]) => i.from === id && live(w, i)) ?? null;
const paceOf = (w, ids, destination) => ids.every(x => mountOf(w, x) && travelPlan(w, x, destination, {mode: 'mounted'}).ok) ? 'mounted' : 'foot';

export function askTravel(w, id, {other, destination}) {
  need(typeof other === 'string' && Object.hasOwn(w.actors, other) && typeof destination === 'string' && Object.hasOwn(w.geography?.places ?? {}, destination), 'Choose a player and a place');
  const why = pairBlock(w, id, other); need(!why, why);
  const plan = travelPlan(w, id, destination, {mode: paceOf(w, [id, other], destination)}); need(plan.ok, plan.why);
  need(!inviteFor(w, other), 'They already have a request to answer today');
  const old = sentBy(w, id); if (old) delete w.travelInvites[old[0]];
  (w.travelInvites ??= {})[other] = {from: id, to: destination, day: w.day};
  return {asked: displayName(w, w.actors[other])};
}
export function withdrawTravel(w, id) { const s = sentBy(w, id); if (s) delete w.travelInvites[s[0]]; return {withdrawn: !!s}; }
export function answerTravel(w, id, {accept, garrison = false}) {
  const i = inviteFor(w, id); need(i, 'That request is no longer open'); need(typeof accept === 'boolean', 'Answer yes or no');
  delete w.travelInvites[id]; if (!accept) return {accepted: false, from: i.from};
  const why = pairBlock(w, id, i.from); need(!why, why);
  const mode = paceOf(w, [id, i.from], i.to), leaveCamp = garrison === true;
  const mine = travelPlan(w, id, i.to, {mode, garrison: leaveCamp}), theirs = travelPlan(w, i.from, i.to, {mode});
  need(mine.ok, mine.why); need(theirs.ok, displayName(w, w.actors[i.from]) + ' cannot set out now');
  personalTravel(w, i.from, i.to, {mode}); personalTravel(w, id, i.to, {mode, garrison: leaveCamp}); // the server undoes both if either fails
  const js = w.exploration.journeys, due = Math.max(js[id].due, js[i.from].due);
  Object.assign(js[id], {due, party: i.from}); Object.assign(js[i.from], {due, party: id});
  return {accepted: true, from: i.from, destination: i.to, days: due - w.day};
}

// Still on the road together: both name each other and are still bound for the same place on the same day.
export function roadCompanion(w, id) {
  const js = w.exploration?.journeys ?? {}, j = js[id], o = j?.party && js[j.party];
  return o && o.party === id && o.destination === j.destination && o.due === j.due && !j.returning && !o.returning ? j.party : null;
}
// What could be handed over: your own things that are not worn or bound to you.
const spare = a => { migrateItems(a); const worn = new Set(Object.values(a.equipment ?? {})); return Object.values(a.items ?? {}).filter(i => !worn.has(i.id) && !i.bound && !i.heirloomLocked && !/^(service|achievement)_token$/.test(i.type)).slice(0, 60).map(i => ({id: i.id, name: WARDROBE[i.type]?.name ?? i.name ?? i.type.replace(/_/g, ' ')})); };
const quantity = (n, what) => n + ' ' + what;
// Free text is locked, so players speak in set phrases. Nothing said is kept.
export const PHRASES = Object.freeze({greet: 'Well met.', thanks: 'My thanks.', follow: 'Follow me.', wait: 'Wait here for me.', ride: 'Let us ride together.', yes: 'Yes, agreed.', no: 'No, not now.', farewell: 'Farewell, and safe roads.'});
function say(w, id, body) {
  need(typeof body.phrase === 'string' && Object.hasOwn(PHRASES, body.phrase), 'Choose something to say'); const why = pairBlock(w, id, body.other); need(!why, why);
  return {said: true, tell: body.other, note: displayName(w, w.actors[id]) + ': ' + PHRASES[body.phrase]};
}
function give(w, id, body) {
  const why = pairBlock(w, id, body.other); need(!why, why); const kinds = ['gold', 'food', 'item'].filter(k => body[k] !== undefined); need(kinds.length === 1, 'Give one thing at a time');
  const kind = kinds[0], what = kind === 'item' ? spare(w.actors[id]).find(i => i.id === body.item)?.name : quantity(body[kind], kind); need(what, 'You cannot give that');
  relationshipAction(w, id, {action: 'gift', other: body.other, [kind]: body[kind]});
  return {gave: what, tell: body.other, note: displayName(w, w.actors[id]) + ' gave you ' + what};
}
export function partyTravelView(w, id) {
  const a = w.actors[id], name = x => displayName(w, w.actors[x]), place = p => w.geography?.places?.[p]?.name ?? null, here = townOf(w, id);
  const people = here && a?.alive ? Object.values(w.accounts ?? {}).map(x => x.actorId).filter(x => x !== id && w.actors[x] && !pairBlock(w, id, x)).map(x => ({id: x, name: name(x), house: houseTitle(houseOf(w.actors[x], w)), bout: boutBlock(w, id, x, pairBlock)})) : [];
  const i = inviteFor(w, id), s = sentBy(w, id), withId = roadCompanion(w, id); let invite = null;
  if (i && w.actors[i.from]) {
    const mode = paceOf(w, [id, i.from], i.to), plan = travelPlan(w, id, i.to, {mode}), camp = !plan.ok && a.soldiers > 0 ? travelPlan(w, id, i.to, {mode, garrison: true}) : null, best = camp?.ok ? camp : plan;
    invite = {from: name(i.from), to: place(i.to), days: best.route?.days ?? null, food: best.route?.food ?? null, toll: best.route?.toll ?? 0, mode, garrison: !!camp?.ok, soldiers: a.soldiers ?? 0, why: pairBlock(w, id, i.from) ?? (best.ok ? null : best.why)};
  }
  return {people, phrases: people.length ? PHRASES : null, bout: playerBoutView(w, id), mission: missionInviteView(w, id, pairBlock), purse: people.length ? {gold: a.gold ?? 0, food: a.food ?? 0, items: spare(a)} : null, invite, asked: s ? {name: name(s[0]), to: place(s[1].to)} : null, with: withId ? name(withId) : null};
}
export function partyAction(w, id, body, secret = '') {
  switch (body?.action) {
    case 'say': return say(w, id, body);
    case 'give': return give(w, id, body);
    case 'mission-ask': case 'mission-answer': case 'mission-leave': return missionAction(w, id, body, {secret, pairBlock});
    case 'bout-ask': case 'bout-answer': case 'bout-order': case 'bout-end': return playerBout(w, id, body, {secret, pairBlock});
    case 'ask': return {...askTravel(w, id, body), tell: body.other};
    case 'withdraw': { const s = sentBy(w, id); return {...withdrawTravel(w, id), tell: s?.[0]}; }
    case 'answer': { const r = answerTravel(w, id, body); return {...r, tell: r.from}; }
    default: throw Error('Unknown travel request');
  }
}
