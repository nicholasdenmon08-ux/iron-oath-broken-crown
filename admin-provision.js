// One audited, one-time provision of gold and food to one player character, for the operator only (private alpha).
// Small by rule: at most 100 of each, and once for each character, ever. It adds to their purse and their food and touches nothing else.
import {isDeepStrictEqual} from 'node:util';

export const PROVISION_MAX = 100;
const FIELDS = new Set(['character', 'gold', 'food', 'reason', 'approval', 'confirm']);
const refuse = (error, status = 409) => { throw Object.assign(Error(error), {status}); };
const text = (v, max) => typeof v === 'string' && v.trim().length >= 3 && v.length <= max && !/[\x00-\x1f]/.test(v);
const amount = v => Number.isSafeInteger(v) && v >= 0 && v <= PROVISION_MAX;

export function provisionPlan(w, body) {
  if (!body || typeof body !== 'object' || Object.keys(body).some(k => !FIELDS.has(k))) refuse('Unknown field', 400);
  const {character, gold, food, reason, approval} = body;
  if (typeof character !== 'string' || !Object.hasOwn(w.actors, character)) refuse('Unknown character', 404);
  if (!amount(gold) || !amount(food) || gold + food === 0) refuse(`Gold and food must each be 0 to ${PROVISION_MAX}, and not both 0`, 400);
  if (!text(reason, 200) || !text(approval, 200)) refuse('Give a reason and who approved it (3-200 characters each)', 400);
  const a = w.actors[character];
  if (!Object.values(w.accounts ?? {}).some(x => (x.characters ?? [x.actorId]).includes(character))) refuse('Only a character a player holds can be provisioned');
  if (!a.alive) refuse('That character is dead');
  if ((w.adminProvisions ?? []).some(p => p.character === character)) refuse('This character has already had their one provision');
  const has = {gold: a.gold ?? 0, food: a.food ?? 0};
  return {character, name: a.name, gold, food, before: has, after: {gold: has.gold + gold, food: has.food + food}};
}

// backup() writes a full copy of the world and returns its name; if it throws, nothing is changed.
export function provision(w, body, {backup, now = Date.now()}) {
  const plan = provisionPlan(w, body), id = plan.character;
  if (body.confirm !== 'PROVISION ' + id) refuse('Confirm with: PROVISION ' + id, 400);
  let saved; try { saved = backup(); } catch { refuse('The backup could not be written, so nothing was given', 503); }
  const before = structuredClone(w), a = w.actors[id];
  a.gold = plan.after.gold; a.food = plan.after.food;
  const check = {...w, actors: {...w.actors, [id]: {...a, gold: before.actors[id].gold, food: before.actors[id].food}}};
  if (!isDeepStrictEqual(check, before)) refuse('The provision would have changed something else, so it was stopped', 500);
  const entry = {at: new Date(now).toISOString(), day: w.day, by: 'operator', character: id, gold: plan.gold, food: plan.food, before: plan.before, after: plan.after, reason: body.reason.trim(), approval: body.approval, backup: saved};
  (w.adminProvisions ??= []).push(entry);
  return {...plan, given: true, audit: entry};
}
