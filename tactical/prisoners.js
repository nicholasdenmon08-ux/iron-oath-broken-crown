// Ransom and exchange of rank-and-file prisoners of war (warLedger.prisoners, written by tactical battles).
// Ransom moves real gold from the soldiers' lord (their purse, or the treasury of a kingdom they rule) to the
// captor through integration.js transferGold, which refuses overdrafts and keeps the ledger. Exchange swaps
// two prisoner groups held by the two lords. Soldiers go back to their own lord with restore(): nobody is
// created or lost. An NPC captor answers at once by a plain rule; a player captor must accept.
import {warLedger} from '../warplus.js';
import {restore} from '../army.js';
import {transferGold} from '../integration.js';

const need = (ok, msg) => { if (!ok) throw Error(msg); };
// Half of each kind's recruitment cost (world.js units[kind][0]).
export const RANSOM = {levy: 5, spear: 11, sword: 17, archer: 15, crossbow: 22, lightCavalry: 20, heavyCavalry: 32, guard: 37, engineer: 7, mercenary: 22};
const count = units => Object.values(units ?? {}).reduce((n, v) => n + v, 0);
export const ransomQuote = p => Object.entries(p.units ?? {}).reduce((n, [k, v]) => n + (RANSOM[k] ?? 5) * v, 0);
const isPlayer = (w, id) => Object.values(w.accounts ?? {}).some(a => a.actorId === id);
const adult = a => a?.alive && a.age >= 18 && !a.provisionalAge;

function payRansom(w, key, payerSource) {
  const l = warLedger(w), p = l.prisoners[key], owner = w.actors[p.from], price = p.offer.price;
  transferGold(w, payerSource, 'actor:' + p.captor, price, 'ransom of ' + count(p.units) + ' prisoners');
  restore(owner, p.units); delete l.prisoners[key];
  (l.ransoms ??= []).push({day: w.day, key, captor: p.captor, from: p.from, soldiers: count(p.units), price});
  if (l.ransoms.length > 200) l.ransoms.splice(0, l.ransoms.length - 200);
  return {ransomed: count(p.units), price};
}
function swap(w, mineKey, theirsKey) {
  const l = warLedger(w), a = l.prisoners[mineKey], b = l.prisoners[theirsKey];
  restore(w.actors[a.from], a.units); restore(w.actors[b.from], b.units);
  delete l.prisoners[mineKey]; delete l.prisoners[theirsKey];
  (l.exchanges ??= []).push({day: w.day, keys: [mineKey, theirsKey], soldiers: [count(a.units), count(b.units)]});
  return {exchanged: [count(a.units), count(b.units)]};
}

export function prisonerAction(w, id, b = {}) {
  const l = warLedger(w), me = w.actors[id]; need(adult(me), 'Only an adult lord may treat for prisoners');
  const p = l.prisoners?.[b.prisoners];
  if (b.action === 'ransom-offer') {
    need(p && p.from === id, 'Those are not your soldiers');
    need(w.actors[p.captor]?.alive, 'Their captor is gone');
    const quote = ransomQuote(p), price = b.price === undefined ? quote : b.price;
    need(Number.isSafeInteger(price) && price > 0 && price <= 100000, 'Name a price in whole gold');
    const source = b.from === 'treasury' ? 'region:' + me.regionId : 'actor:' + id;
    if (b.from === 'treasury') need(w.regions[me.regionId]?.owner === id, 'Only the ruler may pay from the kingdom\'s treasury');
    p.offer = {price, source, day: w.day};
    if (!isPlayer(w, p.captor)) {
      if (price < quote) { delete p.offer; throw Error(w.actors[p.captor].name + ' refuses: the ransom asked is ' + quote + ' gold'); }
      return payRansom(w, b.prisoners, source);
    }
    return {offered: price};
  }
  if (b.action === 'ransom-accept') {
    need(p && p.captor === id && p.offer, 'No ransom offered for those prisoners');
    need(w.day - p.offer.day <= 7, 'That offer has lapsed');
    return payRansom(w, b.prisoners, p.offer.source);
  }
  if (b.action === 'exchange-offer') {
    const theirs = l.prisoners?.[b.for];
    need(p && p.captor === id && theirs && theirs.captor === p.from && theirs.from === id, 'An exchange needs their men in your keeping and yours in theirs');
    if (!isPlayer(w, p.from)) {
      const [x, y] = [count(p.units), count(theirs.units)];
      need(x >= y * .75, w.actors[p.from]?.name + ' wants a fairer exchange');
      return swap(w, b.prisoners, b.for);
    }
    p.exchangeOffer = {for: b.for, day: w.day};
    return {offered: 'exchange'};
  }
  if (b.action === 'exchange-accept') {
    // b.prisoners: the other lord's held group that names an exchange for my held group
    need(p && p.from === id && p.exchangeOffer && w.day - p.exchangeOffer.day <= 7, 'No exchange offered');
    const mine = l.prisoners?.[p.exchangeOffer.for]; need(mine && mine.captor === id && mine.from === p.captor, 'The exchange no longer stands');
    return swap(w, b.prisoners, p.exchangeOffer.for);
  }
  throw Error('Unknown prisoner action');
}
