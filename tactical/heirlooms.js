// Legendary equipment and heirlooms: a persistent identity for each significant item, kept in the existing
// possession history array (possessions.js a.items[id].history), never in a second ownership registry.
// Ported from Rowan's tactical/heirlooms.mjs (6c4768a) and extended: verified history only comes from
// resolved events written by trusted server code (battle settlement, crafting, gifts, inheritance, repairs,
// capture); rumours and legends live apart in item.legends, always labelled with their source and never
// counted as fact. Fame is earned from recorded events, never bought: a purchased item starts with none, and
// nothing here grants combat power beyond the personal-combat protection the armour already has.
const check = (ok, msg) => { if (!ok) throw Error(msg); };
export const VERIFIED_EVENTS = new Set(['forged', 'crafted', 'bought', 'earned', 'gifted', 'inherited', 'captured', 'lost', 'recovered', 'repaired', 'modified', 'inscribed',
  'battle', 'battle-damage', 'broken', 'heroic-deed', 'personal-defeat', 'personal-kill']);
const LEGEND_SOURCES = new Set(['social-memory', 'chronicle', 'library', 'family-tale']);

// Append one verified event. Personal kills and defeats need explicit personal-combat proof from a resolved
// battle; battle participation needs a battle id and wielder. Idempotent on event id.
export function appendItemEvent(item, event) {
  check(item && typeof item.id === 'string' && event?.itemId === item.id && typeof event.id === 'string' && event.id.length > 0 && VERIFIED_EVENTS.has(event.event) && Number.isSafeInteger(event.day) && event.day >= 0, 'invalid item event');
  if (['personal-kill', 'personal-defeat'].includes(event.event)) check(event.source === 'personal-combat' && typeof event.battleId === 'string' && typeof event.wielder === 'string' && typeof event.opponent === 'string' && event.wielder !== event.opponent, 'direct personal combat proof required');
  if (['battle', 'heroic-deed', 'battle-damage'].includes(event.event)) check(typeof event.battleId === 'string' && typeof event.wielder === 'string', 'battle evidence required');
  const history = item.history ??= [];
  if (history.some(e => e.id === event.id)) return false;
  if (event.event === 'personal-kill' && history.some(e => e.event === 'personal-kill' && e.battleId === event.battleId && e.opponent === event.opponent)) return false;
  const {itemId, ...rest} = event;
  history.push({...structuredClone(rest), verified: true});
  return true;
}

// A rumour or legend about an item: told by someone, from a source, and never merged into verified history.
export function addLegend(item, {id, claim, source, day, teller = null}) {
  check(item && typeof id === 'string' && typeof claim === 'string' && claim.trim().length > 0 && LEGEND_SOURCES.has(source) && Number.isSafeInteger(day), 'invalid legend');
  const legends = item.legends ??= [];
  if (legends.some(l => l.id === id)) return false;
  legends.push({id, claim: claim.trim().slice(0, 240), source, day, teller, status: 'unverified'});
  if (legends.length > 24) legends.splice(0, legends.length - 24);
  return true;
}

// The item's chronicle: verified facts and, separately, what is only said of it.
export function itemChronicle(item) {
  const history = structuredClone(item.history ?? []), wielders = [], owners = [], battles = new Map(), kills = new Map();
  const add = (list, v) => { if (v && !list.includes(v)) list.push(v); };
  let repairs = 0, damage = 0, captures = 0, losses = 0, recoveries = 0, deeds = [];
  for (const e of history) {
    add(owners, e.owner); add(wielders, e.wielder);
    if (e.event === 'battle' && e.battleId && !battles.has(e.battleId)) battles.set(e.battleId, {battleId: e.battleId, day: e.day, outcome: e.outcome, place: e.place ?? null});
    if (e.event === 'personal-kill' && e.source === 'personal-combat' && e.opponent && e.battleId) kills.set(e.battleId + ':' + e.opponent, {battleId: e.battleId, opponent: e.opponent, opponentName: e.opponentName ?? null, day: e.day, wielder: e.wielder});
    if (e.event === 'repaired') repairs++;
    if (e.event === 'battle-damage') damage++;
    if (e.event === 'captured') captures++;
    if (e.event === 'lost') losses++;
    if (e.event === 'recovered') recoveries++;
    if (e.event === 'heroic-deed') deeds.push({battleId: e.battleId, deed: e.deed, day: e.day, wielder: e.wielder});
  }
  const creator = item.creator ?? history.find(e => ['crafted', 'forged'].includes(e.event))?.owner ?? null;
  return {id: item.id, name: item.name ?? item.type, type: item.type, creator, owners, wielders, battles: [...battles.values()], confirmedPersonalKills: kills.size, kills: [...kills.values()],
    heroicDeeds: deeds.length, deeds, repairs, damage, captures, losses, recoveries, durability: item.durability ?? 100, fame: itemFame(item),
    history, legends: structuredClone(item.legends ?? [])};
}

// Fame from verified events only: inheritance across generations, battles, deeds and confirmed kills.
export function itemFame(item) {
  const h = item?.history ?? [];
  const inherited = h.filter(e => e.event === 'inherited').length, battles = new Set(h.filter(e => e.event === 'battle').map(e => e.battleId)).size;
  const deeds = h.filter(e => e.event === 'heroic-deed').length, kills = h.filter(e => e.event === 'personal-kill' && e.source === 'personal-combat').length;
  const captured = h.filter(e => e.event === 'captured' || e.event === 'recovered').length;
  const score = inherited * 2 + battles + deeds * 3 + kills * 3 + captured;
  return {score, tier: score >= 20 ? 'legendary' : score >= 10 ? 'renowned' : score >= 4 ? 'storied' : inherited ? 'heirloom' : 'ordinary'};
}
export const notable = item => itemFame(item).tier !== 'ordinary' || !!item?.heirloom;

// Write battle participation to the exact item instances a commander carried in a resolved battle.
export function recordBattleEquipment(item, rec, wielder, {day, outcome, place = null}) {
  check(rec && typeof rec.id === 'string', 'battle must be settled');
  return appendItemEvent(item, {id: rec.id + ':' + wielder + ':' + item.id, itemId: item.id, event: 'battle', battleId: rec.id, wielder, day, outcome, place});
}
