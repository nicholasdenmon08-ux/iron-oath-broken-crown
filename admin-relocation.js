// One audited move of one player character to a settlement in the kingdom they are already in, for the operator only.
// It changes where they stand, and where their camp stands if they are in it. Nothing else: no gold, goods, soldiers, ties or kingdom.
// It refuses rather than interrupts: a character on the road, marching, captive, in battle or in a road encounter is not moved.
import {isDeepStrictEqual} from 'node:util';
import {inTacticalBattle} from './tactical/encounter.js';

const TOWNS = new Set(['city', 'fiefdom', 'fortress', 'village', 'religious']), FIELDS = new Set(['character', 'place', 'reason', 'approval', 'confirm']);
const refuse = (error, status = 409) => { throw Object.assign(Error(error), {status}); };
const text = (v, max) => typeof v === 'string' && v.trim().length >= 3 && v.length <= max && !/[\x00-\x1f]/.test(v);

export function relocationPlan(w, body) {
  if (!body || typeof body !== 'object' || Object.keys(body).some(k => !FIELDS.has(k))) refuse('Unknown field', 400);
  const {character, place, reason, approval} = body;
  if (typeof character !== 'string' || !Object.hasOwn(w.actors, character)) refuse('Unknown character', 404);
  if (typeof place !== 'string' || !Object.hasOwn(w.geography?.places ?? {}, place)) refuse('Unknown place', 404);
  if (!text(reason, 200) || !text(approval, 200)) refuse('Give a reason and who approved it (3-200 characters each)', 400);
  const a = w.actors[character], to = w.geography.places[place], from = w.exploration?.locations?.[character] ?? null, camp = w.encampments?.[character] ?? null;
  if (!Object.values(w.accounts ?? {}).some(x => (x.characters ?? [x.actorId]).includes(character))) refuse('Only a character a player holds can be moved');
  if (!a.alive) refuse('That character is dead');
  if (!TOWNS.has(to.type)) refuse('The destination must be a settlement');
  if (to.region !== a.regionId) refuse('The destination must be in the kingdom the character is in now');
  if (from === place) return {already: true, character, name: a.name, place, placeName: to.name};
  if (w.warLedger?.captives?.[character]) refuse('Held captive');
  if (w.travel?.[character]) refuse('Leading a march');
  if (w.exploration?.journeys?.[character]) refuse('On the road');
  if (w.exploration?.encounters?.[character]) refuse('In the middle of a road encounter');
  if (inTacticalBattle(w, character)) refuse('In a battle');
  if (camp?.delegate) refuse('Their army is under another commander');
  const here = w.geography.places[from]?.region === a.regionId ? from : a.regionId, inCamp = Boolean(camp && camp.place === here);
  if (a.soldiers > 0 && camp && !inCamp) refuse('Their army is camped somewhere else');
  return {already: false, character, name: a.name, from, fromName: w.geography.places[from]?.name ?? null, place, placeName: to.name, soldiers: a.soldiers ?? 0, campMoves: inCamp};
}

// backup() writes a full copy of the world and returns its name; if it throws, nothing is changed.
export function relocate(w, body, {backup, now = Date.now()}) {
  const plan = relocationPlan(w, body); if (plan.already) return {...plan, moved: false};
  if (body.confirm !== 'RELOCATE ' + plan.character) refuse('Confirm with: RELOCATE ' + plan.character, 400);
  if ((w.adminRelocations ?? []).some(r => r.character === plan.character && r.approval === body.approval)) refuse('This approval has already been used for this character');
  let saved; try { saved = backup(); } catch { refuse('The backup could not be written, so nothing was moved', 503); }
  const before = structuredClone(w), id = plan.character;
  ((w.exploration ??= {journeys: {}, locations: {}, encounters: {}}).locations ??= {})[id] = plan.place;
  if (plan.campMoves) w.encampments[id].place = plan.place;
  // Undo those changes on a copy: it must equal the world as it was, or this move touched something it should not have.
  const check = {...w, exploration: {...w.exploration, locations: {...w.exploration.locations}}};
  if (plan.from) check.exploration.locations[id] = plan.from; else delete check.exploration.locations[id];
  if (plan.campMoves) check.encampments = {...w.encampments, [id]: {...w.encampments[id], place: before.encampments[id].place}};
  if (before.exploration?.locations && !isDeepStrictEqual(check, before)) refuse('The move would have changed something else, so it was stopped', 500);
  const entry = {at: new Date(now).toISOString(), day: w.day, by: 'operator', character: id, from: plan.from, to: plan.place, campMoved: plan.campMoves, soldiers: plan.soldiers, reason: body.reason.trim(), approval: body.approval, backup: saved};
  (w.adminRelocations ??= []).push(entry);
  return {...plan, moved: true, audit: entry};
}
