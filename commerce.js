// Economies of scale for trading houses (docs/economic-audit.md, "Economies of scale").
//
// One rule set for everyone: players and autonomous NPC owners act through the same enterpriseAction calls, and
// the same weekly businessTick settles upkeep, storage, spoilage, shipments and contracts for every business.
// No mechanic creates or destroys gold: every fee, wage, toll, penalty and payment is a transfer to a named holder
// (a region treasury, a guild treasury or another purse). Goods can be destroyed (food spoils, a consignment can be
// lost on the road); gold cannot.
//
// Benefits of scale, and what each costs:
//  - bulk purchasing      larger lots (lot cap grows with merchant staff) and cheaper freight per unit for bulk
//                         consignments; offset by the price curve (a large lot walks the price against you).
//  - specialised workers  merchant/sailor staff raise transport efficiency and lot size, artisan staff (coopers)
//                         halve food spoilage, soldier/swordsman staff guard consignments; all paid weekly wages
//                         through employment.js (payroll).
//  - shared infrastructure  members of a region's merchant guild store goods in the guild warehouse at half the
//                         storage rate and pay dues to the guild while they do.
//  - commercial contracts a supply contract with a region's market locks a price for up to eight weekly
//                         deliveries while that market is short; missed deliveries pay a penalty and two misses
//                         break the contract.
//  - regional distribution / multiple locations  branches (charter fee + weekly upkeep) hold warehouses; a factor
//                         buys, stores, ships between locations and sells there without the owner travelling.
//  - storage and transport efficiency  storage is charged per 50 units a week; freight falls per unit with
//                         consignment size and with the house's efficiency; shipments take real route days.
//  - guild membership and professional expertise  the owner's own merchant tier adds efficiency.
// Balanced by: payroll, branch upkeep, storage fees, guild dues, the market toll (the region's tax rate on every
// enterprise sale), food spoilage, consignment risk (higher to or from regions at war), market saturation (the price
// curve) and competition (one market contract per region and good, first come).
import {marketQuote, marketPrice, MARKET_TARGETS, DEFAULT_MARKET_TARGET} from './market-price.js';
import {planRoute, seatOf} from './travel-network.js';
import {draw} from './variation.js';
import {transferGold} from './integration.js';
import {canPay,payMerchant} from './market-funds.js';

export const COMMERCE = {
  BRANCH_FEE: 100,          // charter fee for a branch, paid to the branch region's treasury
  BRANCH_UPKEEP: 3,         // gold a week per branch, paid to the branch region (premises and watch)
  MAX_BRANCHES: 3,          // a house may hold its seat and up to three branches
  STORAGE_UNITS: 50,        // storage costs 1 gold a week per 50 units (rounded up) in a warehouse
  GUILD_STORAGE_UNITS: 100, // ...or per 100 units in the guild warehouse for members of the local merchant guild
  GUILD_DUES: 1,            // gold a week to the guild from each member using its warehouse
  LOT_CAP: 100,             // largest single purchase without staff (the original limit)
  LOT_PER_STAFF: 50,        // each merchant or sailor on the staff adds this to the lot cap
  LOT_MAX: 300,
  FOOD_SPOILAGE: 0.03,      // share of food lost each week in storage or in transit (artisan staff halve it)
  SHIP_RISK: 0.02,          // chance a consignment is lost on the road
  WAR_RISK: 0.10,           // added when either end is at war or blockaded
  GUARD_RISK: 0.005,        // removed per guard tier (soldier or swordsman staff), never below MIN_RISK
  MIN_RISK: 0.005,
  CONTRACT_WEEKS: 8,
  CONTRACT_MIN: 5, CONTRACT_MAX: 100,
  CONTRACT_PENALTY: 0.10,   // of a missed week's value, paid by the supplier to the region
  CONTRACT_MISSES: 2,
};

const tierOf = (a, p) => Math.min(4, Math.floor(Math.min(100, Math.floor((a?.professions?.[p]?.xp ?? 0) / 2)) / 20));
export const commerce = w => w.commerce ??= {contracts: {}, serial: 0, lastDay: -1, lastWeek: -1};

// Staff of an enterprise: active employment contracts naming it as employer.
export function staffOf(w, e) {
  const out = [];
  for (const c of Object.values(w.society?.employment?.contracts ?? {})) {
    if (c.status !== 'active' || c.employer?.type !== 'enterprise' || c.employer.id !== e.id) continue;
    const a = w.actors[c.worker]; if (!a?.alive) continue;
    out.push({id: a.id, profession: c.profession, tier: tierOf(a, c.profession)});
  }
  return out;
}

export const locationsOf = e => [e.region, ...(e.branches ?? []).filter(b => b.status !== 'closed').map(b => b.region)];
export const hasLocation = (e, region) => locationsOf(e).includes(region);
const isGuildMember = (w, id, region) => !!w.advancement?.guilds?.[region + ':merchant']?.members?.[id];

// Everything that scale changes, in one place, so the UI, the NPC planner and the rules read the same numbers.
export function scaleOf(w, e) {
  const owner = w.actors[e.owner], staff = staffOf(w, e);
  const carriers = staff.filter(s => ['merchant', 'sailor'].includes(s.profession));
  const guards = staff.filter(s => ['soldier', 'swordsman'].includes(s.profession));
  const ownerTier = tierOf(owner, 'merchant');
  const efficiency = Math.min(2, 1 + 0.1 * ownerTier + carriers.reduce((n, s) => n + 0.1 * (s.tier + 1), 0));
  return {
    ownerTier, staff: staff.length, efficiency: +efficiency.toFixed(2),
    lotCap: Math.min(COMMERCE.LOT_MAX, COMMERCE.LOT_CAP + COMMERCE.LOT_PER_STAFF * carriers.length),
    spoilage: staff.some(s => s.profession === 'artisan') ? COMMERCE.FOOD_SPOILAGE / 2 : COMMERCE.FOOD_SPOILAGE,
    guardTiers: guards.reduce((n, s) => n + s.tier + 1, 0),
    locations: locationsOf(e),
  };
}

// Freight for a consignment: the first 20 units cost 1 gold per 5, every further unit 1 per 8 (bulk), for each
// three days on the road, divided by the house's transport efficiency. With no staff, 3 days and 20 units or fewer
// this is exactly the original ceil(count / 5).
export function freightCost(count, days = 3, efficiency = 1) {
  const base = Math.min(count, 20) / 5 + Math.max(0, count - 20) / 8;
  return Math.ceil(base * Math.max(1, days) / 3 / Math.max(1, efficiency) - 1e-9);
}
export const marketToll = (r, revenue) => Math.floor(revenue * Math.max(0, Math.min(20, r?.tax ?? 0)) / 100);
export const storageFee = (units, guild) => units > 0 ? Math.ceil(units / (guild ? COMMERCE.GUILD_STORAGE_UNITS : COMMERCE.STORAGE_UNITS)) : 0;
const atWar = (w, x, y) => w.treaties?.[[x, y].sort().join(':')] === 'war';
const blockaded = (w, region) => Object.values(w.naval?.blockades ?? {}).some(b => b?.region === region && b.status !== 'ended');

export function routeBetween(w, from, to, count) {
  try {
    const r = planRoute(w, seatOf(w, from), seatOf(w, to), {mode: 'caravan', party: count});
    if (r?.days) return {days: r.days, toll: r.toll ?? 0};
  } catch { /* fall back to the legacy three-day haul */ }
  return {days: 3, toll: 0};
}

export function shipmentRisk(w, e, from, to) {
  const s = scaleOf(w, e);
  const hostile = atWar(w, from, to) || [from, to].some(r => Object.entries(w.treaties ?? {}).some(([k, v]) => v === 'war' && k.split(':').includes(r)) || blockaded(w, r));
  return Math.max(COMMERCE.MIN_RISK, COMMERCE.SHIP_RISK + (hostile ? COMMERCE.WAR_RISK : 0) - COMMERCE.GUARD_RISK * s.guardTiers);
}

// Every commerce payment is a named transfer on the integration ledger (actor ↔ region). Guild dues go to the guild
// treasury, which the ledger cannot address; they are moved directly and the guild treasury is on the conservation
// books (financialSnapshot 'guild').
const ledger = (w, from, to, amount, reason) => { if (amount > 0) transferGold(w, from, to, amount, reason); return amount; };
const pay = (w, owner, region, amount, reason) => ledger(w, 'actor:' + owner.id, 'region:' + region.id, Math.max(0, Math.min(owner.gold ?? 0, amount)), reason);
const payGuild = (owner, guild, amount) => { const n = Math.max(0, Math.min(owner.gold ?? 0, amount)); owner.gold -= n; guild.treasury = (guild.treasury ?? 0) + n; return n; };

// --- Actions (called from enterpriseAction; `a` is the acting owner, `e` the business) -----------------------------
export function commerceAction(w, a, e, b, check) {
  const s = commerce(w), cargo = w.enterprises.cargo, scale = scaleOf(w, e);
  switch (b.action) {
    case 'openBranch': {
      const r = w.regions[a.regionId];
      check(e.owner === a.id && e.status === 'active' && r?.market && !hasLocation(e, r.id) && (e.branches ?? []).filter(x => x.status !== 'closed').length < COMMERCE.MAX_BRANCHES && !atWar(w, e.region, r.id) && !w.travel?.[a.id] && a.gold >= COMMERCE.BRANCH_FEE, 'cannot open a branch here');
      ledger(w, 'actor:' + a.id, 'region:' + r.id, COMMERCE.BRANCH_FEE, 'branch charter');
      e.branches ??= [];
      const old = e.branches.find(x => x.region === r.id);
      if (old) Object.assign(old, {status: 'open', opened: w.day, missed: 0}); else e.branches.push({region: r.id, opened: w.day, status: 'open', missed: 0});
      return e;
    }
    case 'closeBranch': {
      const br = (e.branches ?? []).find(x => x.region === b.region && x.status !== 'closed');
      check(e.owner === a.id && br && !Object.values(cargo).some(c => c.business === e.id && ['stored', 'shipping'].includes(c.status) && (c.location === br.region || c.to === br.region)), 'empty the branch warehouse first');
      br.status = 'closed'; br.closed = w.day;
      return e;
    }
    case 'store': {
      const c = cargo[b.cargo];
      check(e.owner === a.id && c?.business === e.id && c.status === 'held' && hasLocation(e, a.regionId) && !w.travel?.[a.id], 'no warehouse of this house here');
      c.status = 'stored'; c.location = a.regionId; c.storedDay = w.day;
      return c;
    }
    case 'ship': {
      const c = cargo[b.cargo], from = c?.location, to = b.to;
      check(e.owner === a.id && e.status === 'active' && c?.business === e.id && c.status === 'stored' && hasLocation(e, to) && to !== from && !atWar(w, from, to), 'cannot ship that consignment');
      const route = routeBetween(w, from, to, c.count), freight = freightCost(c.count, route.days, scale.efficiency) + route.toll;
      check(a.gold >= freight, 'cannot pay the carriers');
      ledger(w, 'actor:' + a.id, 'region:' + from, freight, 'freight');
      c.freight = (c.freight ?? 0) + freight; c.status = 'shipping'; c.to = to; c.due = w.day + route.days; c.departed = w.day;
      return c;
    }
    case 'contract': {
      const r = w.regions[b.region], q = b.quantity, weeks = b.weeks, good = b.good;
      check(e.owner === a.id && e.status === 'active' && r?.market && hasLocation(e, r.id) && ['food', 'wood', 'iron'].includes(good) && Number.isSafeInteger(q) && q >= COMMERCE.CONTRACT_MIN && q <= COMMERCE.CONTRACT_MAX && Number.isSafeInteger(weeks) && weeks >= 1 && weeks <= COMMERCE.CONTRACT_WEEKS, 'invalid supply contract');
      const target = MARKET_TARGETS[good] ?? DEFAULT_MARKET_TARGET, volume = q * weeks;
      check((r.market[good] ?? 0) + volume <= target, 'that market is not short of ' + good);
      check(!Object.values(s.contracts).some(x => x.status === 'active' && x.region === r.id && x.good === good), 'another house already holds that contract');
      // The price is the average the market would pay for the whole volume delivered now, so a contract cannot be
      // used to sell into a shortage at the shortage price after the shortage has gone.
      const price = Math.floor(marketQuote(r, good, volume, false) / volume);
      check(price >= 1 && canPay(r, price * q), 'that market cannot pay');
      const key = 'contract-' + ++s.serial;
      return s.contracts[key] = {id: key, business: e.id, region: r.id, good, quantity: q, price, weeks, delivered: 0, missed: 0, signed: w.day, next: w.day + 7, status: 'active'};
    }
    default: check(false, 'unknown enterprise action');
  }
}

// --- Weekly and daily settlement -----------------------------------------------------------------------------------
function sellStored(w, e, c, r) {
  const revenue = marketQuote(r, c.good, c.count, false), toll = marketToll(r, revenue);
  if (!canPay(r, revenue - toll)) return false;
  payMerchant(w, r, e.owner, revenue - toll, 'factor sale');
  r.market[c.good] = (r.market[c.good] ?? 0) + c.count;
  c.status = 'sold'; c.closed = w.day; c.destination = r.id; c.toll = toll; c.profit = revenue - toll - c.cost - (c.freight ?? 0); e.profit = (e.profit ?? 0) + c.profit;
  return true;
}

export function businessTick(w, secret = 'commerce') {
  const s = commerce(w);
  if (s.lastDay === w.day) return; s.lastDay = w.day;
  const ent = w.enterprises; if (!ent) return;
  // Daily: consignments arrive, or are lost on the road.
  for (const c of Object.values(ent.cargo)) {
    if (c.status !== 'shipping' || c.due > w.day) continue;
    const e = ent.records[c.business];
    if (!e || draw(secret, 'consignment', c.id, c.departed) < shipmentRisk(w, e, c.location, c.to)) { c.status = 'lost'; c.lostDay = c.closed = w.day; continue; }
    c.status = 'stored'; c.location = c.to; c.storedDay = w.day; delete c.to; delete c.due;
  }
  if (w.day % 7 !== 0) return;
  const byBusiness = {};
  for (const c of Object.values(ent.cargo)) if (['stored', 'shipping', 'held'].includes(c.status)) (byBusiness[c.business] ??= []).push(c);
  for (const e of Object.values(ent.records)) {
    const owner = w.actors[e.owner], goods = byBusiness[e.id] ?? [];
    if (!owner) continue;
    const scale = (e.branches?.length || goods.length) ? scaleOf(w, e) : null;
    // Food spoils in storage and in transit (not in the owner's own hands: held cargo is the original caravan).
    for (const c of goods) if (c.good === 'food' && ['stored', 'shipping'].includes(c.status)) {
      const lost = Math.min(c.count, Math.floor(c.count * scale.spoilage) || (c.count >= 10 ? 1 : 0));
      if (lost) { c.count -= lost; c.spoiled = (c.spoiled ?? 0) + lost; if (!c.count) { c.status = 'spoiled'; c.closed = w.day; } }
    }
    if (e.status !== 'active') continue;
    // Branch upkeep; three unpaid weeks close the branch and its factor sells what it holds.
    for (const br of e.branches ?? []) {
      if (br.status === 'closed') continue;
      const r = w.regions[br.region]; if (!r) continue;
      const paid = pay(w, owner, r, COMMERCE.BRANCH_UPKEEP, 'branch upkeep');
      br.missed = paid < COMMERCE.BRANCH_UPKEEP ? (br.missed ?? 0) + 1 : 0;
      if (br.missed >= 3) {
        for (const c of goods) if (c.status === 'stored' && c.location === br.region && (c.origin !== br.region ? sellStored(w, e, c, r) : false)) { /* sold */ }
        for (const c of goods) if (c.status === 'stored' && c.location === br.region) { c.status = 'held'; delete c.location; }
        br.status = 'closed'; br.closed = w.day;
      }
    }
    // Storage, at the guild rate for members of the local merchant guild (who pay its dues).
    const stored = {};
    for (const c of goods) if (c.status === 'stored') stored[c.location] = (stored[c.location] ?? 0) + c.count;
    for (const [region, units] of Object.entries(stored)) {
      const r = w.regions[region]; if (!r) continue;
      const guild = isGuildMember(w, owner.id, region);
      pay(w, owner, r, storageFee(units, guild), 'storage');
      if (guild) payGuild(owner, w.advancement.guilds[region + ':merchant'], COMMERCE.GUILD_DUES);
    }
  }
  // Market supply contracts: weekly delivery from the house's warehouse in that region.
  for (const k of Object.values(s.contracts)) {
    if (k.status !== 'active' || w.day < k.next) continue;
    const e = ent.records[k.business], r = w.regions[k.region], owner = w.actors[e?.owner];
    if (!e || e.status !== 'active' || !owner?.alive || !r || !hasLocation(e, r.id)) { k.status = 'ended'; continue; }
    k.next = w.day + 7;
    const value = k.price * k.quantity;
    if (!canPay(r, value)) { k.status = 'suspended'; k.reason = 'the market could not pay'; continue; }
    const lots = Object.values(ent.cargo).filter(c => c.business === e.id && c.status === 'stored' && c.location === r.id && c.good === k.good && c.origin !== r.id).sort((x, y) => x.storedDay - y.storedDay || x.id.localeCompare(y.id));
    if (lots.reduce((n, c) => n + c.count, 0) < k.quantity) {
      k.missed++; k.penalties = (k.penalties ?? 0) + pay(w, owner, r, Math.ceil(value * COMMERCE.CONTRACT_PENALTY), 'contract penalty');
      if (k.missed >= COMMERCE.CONTRACT_MISSES) k.status = 'breached';
      continue;
    }
    let left = k.quantity, cost = 0;
    for (const c of lots) {
      if (!left) break;
      const n = Math.min(left, c.count), share = Math.round(c.cost * n / c.count), fr = Math.round((c.freight ?? 0) * n / c.count);
      c.count -= n; c.cost -= share; if (c.freight) c.freight -= fr; cost += share + fr; left -= n;
      if (!c.count) { c.status = 'delivered'; c.destination = r.id; c.closed = w.day; }
    }
    const toll = marketToll(r, value);
    payMerchant(w, r, owner.id, value - toll, 'supply contract delivery');
    r.market[k.good] = (r.market[k.good] ?? 0) + k.quantity;
    e.profit = (e.profit ?? 0) + value - toll - cost;
    k.delivered++; k.revenue = (k.revenue ?? 0) + value - toll;
    if (k.delivered >= k.weeks) k.status = 'fulfilled';
  }
  for (const [id, k] of Object.entries(s.contracts)) if (k.status !== 'active' && w.day - k.next > 120) delete s.contracts[id];
  // Closed consignments are kept 180 days for the owner's records, then dropped so the save does not grow.
  for (const [id, c] of Object.entries(ent.cargo)) if (Number.isFinite(c.closed) && w.day - c.closed > 180) delete ent.cargo[id];
}

// --- Autonomous NPC owners: the same actions, chosen by a simple margin rule ----------------------------------------
// Weekly, an NPC house (owner not travelling) may: open a branch where its owner stands, if it is rich enough;
// have its factor sell stored goods that clear their cost; sign a supply contract with a short market at one of its
// locations; and buy at its cheapest location and ship to the location where the goods sell for more than cost,
// freight, toll and a margin. Every step is an enterpriseAction, so the rules and refusals are the players'.
export function autonomousCommerce(w, act) {
  if (w.day % 7 !== 0) return;
  const ent = w.enterprises; if (!ent) return;
  const s = commerce(w), cargoOf = {};
  for (const c of Object.values(ent.cargo)) if (['stored', 'shipping'].includes(c.status)) (cargoOf[c.business] ??= []).push(c);
  for (const e of Object.values(ent.records)) {
    const a = w.actors[e.owner];
    if (e.status !== 'active' || a?.kind !== 'npc' || a.id === 'rowan' || a.accountId || !a.alive || (a.age ?? 0) < 18 || w.warLedger?.captives?.[a.id]) continue;
    const reserve = 200, scale = scaleOf(w, e);
    // A branch where the owner's caravan has arrived.
    if (!w.travel?.[a.id] && w.regions[a.regionId]?.market && !hasLocation(e, a.regionId) && a.gold >= reserve + 3 * COMMERCE.BRANCH_FEE && (e.branches ?? []).filter(x => x.status !== 'closed').length < COMMERCE.MAX_BRANCHES)
      try { act(a.id, {action: 'openBranch', business: e.id}); } catch { /* refused */ }
    const locs = locationsOf(e);
    if (locs.length < 2) continue;
    // Factor sales of stored goods that clear their cost (or that have waited four weeks).
    for (const c of cargoOf[e.id] ?? []) {
      if (c.status !== 'stored' || c.origin === c.location) continue;
      const r = w.regions[c.location], revenue = marketQuote(r, c.good, c.count, false);
      if (Object.values(s.contracts).some(k => k.status === 'active' && k.business === e.id && k.region === c.location && k.good === c.good)) continue;
      if (revenue - marketToll(r, revenue) > c.cost + (c.freight ?? 0) || w.day - (c.storedDay ?? w.day) >= 28) try { act(a.id, {action: 'sell', business: e.id, cargo: c.id}); } catch { /* refused */ }
    }
    // A supply contract with a short market at one of its locations.
    for (const region of locs) {
      const r = w.regions[region]; if (!r?.market) continue;
      for (const good of ['wood', 'iron', 'food']) {
        const q = 10, weeks = 4, target = MARKET_TARGETS[good];
        if ((r.market[good] ?? 0) + q * weeks > target) continue;
        const source = locs.filter(x => x !== region).map(x => w.regions[x]).filter(x => x?.market && (x.market[good] ?? 0) >= 4 * q).sort((x, y) => marketPrice(x, good) - marketPrice(y, good))[0];
        if (!source) continue;
        const price = Math.floor(marketQuote(r, good, q * weeks, false) / (q * weeks)), unit = marketQuote(source, good, q) / q + freightCost(q, routeBetween(w, source.id, region, q).days, scale.efficiency) / q;
        if (price - unit < 2) continue;
        try { act(a.id, {action: 'contract', business: e.id, region, good, quantity: q, weeks}); } catch { /* refused */ }
      }
    }
    // Distribution: buy at one location and ship to another where it sells for more than it costs to get there.
    const busy = (cargoOf[e.id] ?? []).filter(c => ['stored', 'shipping'].includes(c.status)).length;
    if (busy >= 2 * locs.length) continue;
    let best = null;
    for (const from of locs) for (const to of locs) {
      if (from === to || atWar(w, from, to)) continue;
      const R = w.regions[from], Q = w.regions[to];
      for (const good of ['food', 'wood', 'iron']) {
        const owed = Object.values(s.contracts).filter(k => k.status === 'active' && k.business === e.id && k.region === to && k.good === good).reduce((n, k) => n + k.quantity * 2, 0);
        const n = Math.min(scale.lotCap, Math.max(owed, 20), (R.market[good] ?? 0) - (good === 'food' ? Math.ceil((R.population ?? 0) / 90) * 7 : 10));
        if (n < 10) continue;
        const cost = marketQuote(R, good, n), route = routeBetween(w, from, to, n), freight = freightCost(n, route.days, scale.efficiency) + route.toll;
        const revenue = owed ? Object.values(s.contracts).find(k => k.status === 'active' && k.business === e.id && k.region === to && k.good === good).price * n : marketQuote(Q, good, n, false);
        const margin = revenue - marketToll(Q, revenue) - cost - freight - storageFee(n, false) * 2;
        if (margin > Math.max(10, n / 2) && a.gold - cost - freight >= reserve && (!best || margin > best.margin)) best = {from, to, good, n, margin};
      }
    }
    if (best) try { const c = act(a.id, {action: 'buy', business: e.id, good: best.good, count: best.n, at: best.from}); act(a.id, {action: 'ship', business: e.id, cargo: c.id, to: best.to}); } catch { /* refused */ }
  }
}
