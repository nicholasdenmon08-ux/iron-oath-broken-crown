// Who pays when a merchant or craftsman sells to a kingdom's market. The people who will use the goods pay first, from their
// common purse; the treasury covers the rest, but never with the last quarter of its goal: a poor kingdom goes without dear
// goods rather than bankrupt itself for them. Gold only changes hands. Provisional balance for Nicholas and Sid.
import {transferGold} from './integration.js';
import {treasuryGoal} from './public-finance.js';
export const PEOPLE_SHARE = 1 / 4; // the most of the common purse that goes on one lot
const people = r => Math.max(0, Math.floor((r?.demography?.purse ?? 0) * PEOPLE_SHARE));
// A region without a budget (small test worlds, saves before the first tick) spends what it has, as before.
export const marketFunds = r => !r ? 0 : r.budget ? Math.max(0, r.treasury - Math.floor(treasuryGoal(r) / 4)) : r.treasury;
export const canPay = (r, amount) => !!r && marketFunds(r) + people(r) >= amount;
export function payMerchant(w, r, actor, amount, reason) {
  if (!(amount > 0)) return; if (!canPay(r, amount)) throw Error('that market cannot pay');
  const own = Math.min(people(r), amount); if (own) transferGold(w, 'commons:' + r.id, 'actor:' + actor, own, reason);
  if (amount > own) transferGold(w, 'region:' + r.id, 'actor:' + actor, amount - own, reason);
}
