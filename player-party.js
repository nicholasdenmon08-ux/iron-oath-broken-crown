// Two players travelling together. One asks, the other agrees, and only then do both set out: each on their own journey, with their
// own provisions, tolls, soldiers and companions, on the same road and due on the same day. Nobody is moved without agreeing, and
// either may turn back or stop alone, because neither journey owns the other.
import {mountOf, personalTravel, travelPlan} from './exploration.js';
import {whereabouts} from './settlement-view.js';
import {displayName} from './npc-identity.js';
import {inTacticalBattle} from './tactical/encounter.js';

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
export function partyTravelView(w, id) {
  const a = w.actors[id], name = x => displayName(w, w.actors[x]), place = p => w.geography?.places?.[p]?.name ?? null, here = townOf(w, id);
  const people = here && a?.alive ? Object.values(w.accounts ?? {}).map(x => x.actorId).filter(x => x !== id && w.actors[x] && !pairBlock(w, id, x)).map(x => ({id: x, name: name(x)})) : [];
  const i = inviteFor(w, id), s = sentBy(w, id), withId = roadCompanion(w, id); let invite = null;
  if (i && w.actors[i.from]) {
    const mode = paceOf(w, [id, i.from], i.to), plan = travelPlan(w, id, i.to, {mode}), camp = !plan.ok && a.soldiers > 0 ? travelPlan(w, id, i.to, {mode, garrison: true}) : null, best = camp?.ok ? camp : plan;
    invite = {from: name(i.from), to: place(i.to), days: best.route?.days ?? null, food: best.route?.food ?? null, toll: best.route?.toll ?? 0, mode, garrison: !!camp?.ok, soldiers: a.soldiers ?? 0, why: pairBlock(w, id, i.from) ?? (best.ok ? null : best.why)};
  }
  return {people, invite, asked: s ? {name: name(s[0]), to: place(s[1].to)} : null, with: withId ? name(withId) : null};
}
export function partyAction(w, id, body) {
  switch (body?.action) {
    case 'ask': return {...askTravel(w, id, body), tell: body.other};
    case 'withdraw': { const s = sentBy(w, id); return {...withdrawTravel(w, id), tell: s?.[0]}; }
    case 'answer': { const r = answerTravel(w, id, body); return {...r, tell: r.from}; }
    default: throw Error('Unknown travel request');
  }
}
