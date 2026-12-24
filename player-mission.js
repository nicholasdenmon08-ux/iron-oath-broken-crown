// A mission two players take on together. One asks with a plan, the other agrees and may add soldiers of their own; only then does the
// ordinary mission begin (engine.js decide). The gold is shared equally, each keeps their own soldiers and bears their own losses, and
// the supporter may leave: their soldiers go home with them.
import {decide, missionOf} from './engine.js';
import {detach, restore} from './army.js';
import {displayName} from './npc-identity.js';
const need = (ok, why) => { if (!ok) throw Error(why); };
const TROOPS = ['assault', 'defend'], name = (w, id) => displayName(w, w.actors[id]);
const invite = (w, id) => { const i = w.missionInvites?.[id]; return i?.day === w.day ? i : null; }; // unanswered requests lapse with the day
const troops = (w, id, n) => { need(Number.isSafeInteger(n) && n >= 0 && n <= (w.actors[id].soldiers ?? 0), 'You do not have that many soldiers'); return n; };
const sharedWork = (w, id, m) => m?.status === 'available' && w.day < m.expires && m.realm === w.actors[id]?.realm && m.category !== 'childhood' && !m.authority && !m.responses[id];
// Why these two cannot take on this mission together now, or null.
function block(w, id, other, m, pairBlock) {
  return pairBlock(w, id, other) ?? (!sharedWork(w, id, m) ? 'That mission is no longer open' : m.issuerId === other || m.targetId === other ? 'They cannot take part in this mission' : missionOf(w, id) ? 'Finish your present mission first' : missionOf(w, other) || w.retinue?.away?.[other] ? 'They are already on a mission' : null);
}
export function missionAction(w, id, body, {secret, pairBlock}) {
  if (body.action === 'mission-ask') {
    const m = Object.hasOwn(w.missions, body.missionId ?? '') ? w.missions[body.missionId] : null; need(typeof body.other === 'string' && Object.hasOwn(w.actors, body.other), 'Choose a player');
    const why = block(w, id, body.other, m, pairBlock); need(!why, why); need(m.approaches.includes(body.approach), 'Unknown approach'); const soldiers = troops(w, id, body.soldiers ?? 0);
    need(soldiers > 0 || !TROOPS.includes(body.approach), 'That approach needs soldiers'); need(w.actors[id].gold >= m.cost.gold && w.actors[id].food >= m.cost.food, 'You do not have the supplies for it');
    need(!invite(w, body.other), 'They already have a mission to answer today');
    for (const [k, i] of Object.entries(w.missionInvites ?? {})) if (i.from === id || i.day !== w.day) delete w.missionInvites[k];
    (w.missionInvites ??= {})[body.other] = {from: id, mission: m.id, approach: body.approach, soldiers, day: w.day};
    return {asked: name(w, body.other), tell: body.other};
  }
  if (body.action === 'mission-answer') {
    const i = invite(w, id); need(i, 'That request is no longer open'); need(typeof body.accept === 'boolean', 'Answer yes or no'); delete w.missionInvites[id];
    if (!body.accept) return {accepted: false, tell: i.from, note: name(w, id) + ' is not coming on the mission'};
    const m = w.missions[i.mission], why = block(w, i.from, id, m, pairBlock); need(!why, why); const mine = troops(w, id, body.soldiers ?? 0);
    decide(w, {missionId: m.id, actorId: i.from, decision: 'accept', approach: i.approach, soldiers: i.soldiers, secret});
    Object.assign(m.assignment, {party: [id], joint: [id], allies: {[id]: {soldiers: mine, detachment: detach(w.actors[id], mine)}}}); w.journal.push({day: w.day, mission: m.id, actor: id, event: 'joined'});
    return {accepted: true, days: m.assignment.due - w.day, tell: i.from, note: name(w, id) + ' joins you on the mission: ' + m.title};
  }
  if (body.action !== 'mission-leave') throw Error('Unknown mission request');
  const m = missionOf(w, id); need(m?.assignment.joint?.includes(id), 'You are not on a shared mission'); leave(w, m, id); return {left: true, tell: m.assignment.actorId, note: name(w, id) + ' has left the mission'};
}
function leave(w, m, id) {
  const a = m.assignment, mine = a.allies?.[id]; if (mine) { restore(w.actors[id], mine.detachment); delete a.allies[id]; }
  a.party = a.party.filter(x => x !== id); a.joint = a.joint.filter(x => x !== id); w.journal.push({day: w.day, mission: m.id, actor: id, event: 'left'});
}
export function missionInviteView(w, id, pairBlock) {
  const i = invite(w, id), m = i && w.missions[i.mission]; if (!m || !w.actors[i.from]) return null;
  return {from: name(w, i.from), title: m.title, text: m.description ?? m.objective ?? '', approach: i.approach, theirs: i.soldiers, have: w.actors[id].soldiers ?? 0, days: m.duration, gold: Math.floor((m.escrow ?? 0) / 2), why: block(w, i.from, id, m, pairBlock)};
}
