// House arms: the head of a house chooses its shield (Wardrobe > House arms). Stored on that character as
// a.heraldry; appearance.js heraldryOf reads it for them and for the children who bear their arms. Free, one change
// a week, and only designs the shield painter really draws (paperdoll.js drawArms has no lion, eagle, boar or stag).
import {TINCTURES, METALS, COLOURS, DIVISIONS, CHARGES, heraldryOf, houseOf} from './appearance.js';
const need = (ok, why) => { if (!ok) throw Error(why); };
export const ARMS_CHARGES = CHARGES.filter(c => ['none', 'star', 'crescent', 'tower', 'key', 'rose'].includes(c));
export const ARMS_DIVISIONS = DIVISIONS.filter(d => d !== 'cross'); // the approved knight's surcoat refuses it (knight-core.js)
export const ARMS_REST = 7; // days between changes

// Why this character may not change their arms now, or null.
export function armsBlock(w, id) {
  const a = w.actors[id];
  if (!a?.alive) return 'Only the living bear arms';
  if ((a.age ?? 0) < 18) return 'You may choose arms when you come of age';
  const head = (a.parentIds ?? []).map(p => w.actors[p]).find(p => p?.alive && houseOf(p, w) === houseOf(a, w));
  if (head) return head.name + ' is head of your house and chooses its arms';
  const wait = Number.isFinite(a.armsDay) ? a.armsDay + ARMS_REST - (w.day ?? 0) : 0;
  return wait > 0 ? 'The heralds will record a new change in ' + wait + (wait === 1 ? ' day' : ' days') : null;
}
export function armsView(w, id) {
  const {house, field, other, division, charge, colours} = heraldryOf(w, w.actors[id]);
  return {current: {house, field, other, division, charge, colours}, why: armsBlock(w, id), tinctures: TINCTURES, metals: METALS, divisions: ARMS_DIVISIONS, charges: ARMS_CHARGES, rest: ARMS_REST};
}
export function chooseArms(w, id, b = {}) {
  const why = armsBlock(w, id); need(!why, why);
  const {field, other, division, charge} = b, a = w.actors[id];
  need([...METALS, ...COLOURS].includes(field) && [...METALS, ...COLOURS].includes(other), 'Choose two of the heralds\' colours');
  need(METALS.includes(field) !== METALS.includes(other), 'Pair a metal (gold or silver) with a colour');
  need(ARMS_DIVISIONS.includes(division), 'Choose a pattern from the list'); need(ARMS_CHARGES.includes(charge), 'Choose an emblem from the list');
  const now = heraldryOf(w, a), same = h => h && h.field === field && h.other === other && h.division === division && h.charge === charge;
  need(!same(now), 'Those are already your arms');
  need(!Object.values(w.actors).some(o => o.id !== id && o.alive && same(o.heraldry) && houseOf(o, w) !== houseOf(a, w)), 'Another house already bears those arms');
  a.heraldry = {house: houseOf(a, w), field, other, division, charge, colours: {field: TINCTURES[field], other: TINCTURES[other]}}; a.armsDay = w.day ?? 0;
  return {arms: a.heraldry};
}
