// Relationships: friendship and rivalry layered on the existing per-actor relationship stores
// (a.relationships[other], a.trust[other], a.travelContacts[other]); no parallel trust store.
// Bond markers live on a.relationships[other].bond and are private to the two people involved,
// unless both choose to acknowledge a friendship publicly.
//
// Actions: befriend (mutual consent), accept/decline, rival (one-sided), reconcile, gift (real gold
// or a real item), introduce (a trusted third party), acknowledge (mutual public acknowledgement).
import {socialTrust, rememberMeeting} from './social-memory.js';
import {migrateItems} from './possessions.js';
import {hiddenHeirs} from './heir-privacy.js';
import {displayName} from './npc-identity.js';
import {society, refuse, isMinor, isCaptive, isPlayer, isAutonomousNpc, adjustTrust, moveGold, kin} from './society-common.js';

export const FRIEND_TRUST = 55, INTRODUCER_TRUST = 50, GIFT_MAX = 1000, REQUEST_DAYS = 14, FOOD_MAX = 100;
const bond = (a, other) => a?.relationships?.[other]?.bond ?? null;
function setBond(a, other, value, day) {
  a.relationships ??= {};
  const r = a.relationships[other] ??= {};
  if (value) { r.bond = value; r.since = day; } else { delete r.bond; delete r.since; delete r.acknowledged; }
}
const blocked = (w, a, b) => {
  const x = w.accounts?.[a.accountId], y = w.accounts?.[b.accountId];
  return !!(x && y && (x.blocked?.includes(y.id) || y.blocked?.includes(x.id)));
};

function pair(w, id, other, {sameRegion = true} = {}) {
  const a = w.actors[id], b = w.actors[other];
  if (!a?.alive || !b?.alive || id === other) refuse('unavailable', 'That person is not available');
  if (hiddenHeirs(w, id).has(other)) refuse('unavailable', 'That person is not available');
  if (isCaptive(w, id) || isCaptive(w, other)) refuse('captive', 'A captive cannot do this');
  if (sameRegion && a.regionId !== b.regionId) refuse('distance', `${displayName(w, b)} is not nearby`);
  if (blocked(w, a, b)) refuse('blocked', 'That person is not accepting contact');
  return [a, b];
}

export function relationshipAction(w, id, body = {}) {
  const s = society(w).relationships;
  switch (body.action) {
    case 'befriend': {
      const [a, b] = pair(w, id, body.other);
      if (isMinor(w, a) || isMinor(w, b)) refuse('minor', 'Friendships between adults and minors are not available; childhood companions form through upbringing');
      if (bond(a, b.id) === 'friend') refuse('duplicate', `You are already friends with ${displayName(w, b)}`);
      if (Object.values(s.requests).some(r => r.status === 'pending' && r.from === id && r.to === b.id)) refuse('duplicate', 'A request is already pending');
      if (bond(b, id) === 'rival') refuse('rival', `${displayName(w, b)} regards you as a rival`);
      const trust = socialTrust(b, id);
      if (isAutonomousNpc(b)) {
        if (trust < FRIEND_TRUST) refuse('trust', `${displayName(w, b)} does not know you well enough yet (trust grows through conversation, hospitality, gifts and introductions)`);
        makeFriends(w, a, b); return {status: 'accepted'};
      }
      const k = String(++s.serial);
      return s.requests[k] = {id: k, from: id, to: b.id, status: 'pending', day: w.day, expires: w.day + REQUEST_DAYS};
    }
    case 'accept': case 'decline': {
      const r = s.requests[body.request];
      if (!r || r.to !== id || r.status !== 'pending') refuse('authority', 'Request unavailable');
      if (r.expires < w.day) { r.status = 'expired'; refuse('expired', 'That request has expired'); }
      if (body.action === 'decline') { r.status = 'declined'; return r; }
      const [a, b] = pair(w, r.from, id);
      if (isMinor(w, a) || isMinor(w, b)) refuse('minor', 'Friendships between adults and minors are not available');
      makeFriends(w, a, b); r.status = 'accepted'; return r;
    }
    case 'rival': {
      const [a, b] = pair(w, id, body.other, {sameRegion: false});
      if (isMinor(w, a) || isMinor(w, b)) refuse('minor', 'Rivalries involving minors are not available');
      if (bond(a, b.id) === 'rival') refuse('duplicate', 'Already a rival');
      setBond(a, b.id, 'rival', w.day); adjustTrust(w, id, b.id, -10);
      if (bond(b, id) === 'friend') setBond(b, id, null);
      return {status: 'rival'};
    }
    case 'reconcile': {
      const a = w.actors[id];
      if (!a?.alive || bond(a, body.other) !== 'rival') refuse('authority', 'No rivalry to set aside');
      setBond(a, body.other, null); return {status: 'reconciled'};
    }
    case 'unfriend': {
      const a = w.actors[id], b = w.actors[body.other];
      if (!a?.alive || bond(a, body.other) !== 'friend') refuse('authority', 'Not a friend');
      setBond(a, body.other, null); if (b && bond(b, id) === 'friend') setBond(b, id, null);
      return {status: 'ended'};
    }
    case 'acknowledge': {
      const a = w.actors[id];
      if (!a?.alive || bond(a, body.other) !== 'friend' || typeof body.public !== 'boolean') refuse('authority', 'Only a friendship can be acknowledged');
      a.relationships[body.other].acknowledged = body.public; return {acknowledged: body.public};
    }
    case 'gift': return gift(w, id, body);
    case 'introduce': return introduce(w, id, body);
    default: refuse('action', 'Unknown relationship action');
  }
}

function makeFriends(w, a, b) {
  setBond(a, b.id, 'friend', w.day); setBond(b, a.id, 'friend', w.day);
  adjustTrust(w, a.id, b.id, 3); adjustTrust(w, b.id, a.id, 3);
}

// Gifts are real: gold moves between purses; an item record (with history) moves between owners.
// One gift per giver/recipient per day. Gifts to minors only from kin.
function gift(w, id, body) {
  const [a, b] = pair(w, id, body.other);
  if (isMinor(w, a) && !kin(w, a, b) || isMinor(w, b) && !kin(w, a, b)) refuse('minor', 'Gifts involving minors are only possible within the family');
  if (bond(b, id) === 'rival') refuse('rival', `${displayName(w, b)} will not accept gifts from a rival`);
  const s = society(w).relationships, k = id + '>' + b.id + (body.food !== undefined ? ':food' : ''); // bread is given besides the day's one present
  if (s.gifts[k] === w.day) refuse('rested', `You have already given ${displayName(w, b)} a gift today`);
  let worth;
  if (body.gold !== undefined) {
    if (!Number.isSafeInteger(body.gold) || body.gold < 1 || body.gold > GIFT_MAX) refuse('amount', `Gifts of gold must be 1 to ${GIFT_MAX}`);
    if ((a.gold ?? 0) < body.gold) refuse('funds', 'You do not have that much gold');
    moveGold(w, 'actor:' + id, 'actor:' + b.id, body.gold, 'gift');
    worth = body.gold;
  } else if (typeof body.item === 'string') {
    migrateItems(a); const item = a.items?.[body.item];
    if (!item) refuse('item', 'You do not own that item');
    if (Object.values(a.equipment ?? {}).includes(body.item)) refuse('item', 'Unequip the item before giving it');
    if (item.bound || item.heirloomLocked) refuse('item', 'That item cannot be given away');
    migrateItems(b);
    delete a.items[body.item];
    a.inventory ??= {}; a.inventory[item.type] = Math.max(0, (a.inventory[item.type] ?? 0) - 1);
    item.history = [...(item.history ?? []), {owner: b.id, event: 'gift', from: id, day: w.day}].slice(-30);
    b.items[body.item] = item; b.inventory ??= {}; b.inventory[item.type] = (b.inventory[item.type] ?? 0) + 1;
    worth = 10 + Math.floor((item.quality ?? 50) / 5);
  } else if (body.food !== undefined) {
    if (!Number.isSafeInteger(body.food) || body.food < 1 || body.food > FOOD_MAX) refuse('amount', `Gifts of food must be 1 to ${FOOD_MAX}`);
    if ((a.food ?? 0) < body.food) refuse('funds', 'You do not have that much food');
    a.food -= body.food; b.food = (b.food ?? 0) + body.food; worth = body.food;
  } else refuse('gift', 'Choose gold, food or an item to give');
  s.gifts[k] = w.day;
  if (Object.keys(s.gifts).length > 20000) for (const [x, d] of Object.entries(s.gifts)) if (d < w.day) delete s.gifts[x];
  const gain = Math.min(10, 1 + Math.floor(worth / 10));
  adjustTrust(w, b.id, id, gain);
  return {status: 'given', trustGain: gain};
}

// A trusted acquaintance introduces two people who are both present. Each introduced party must
// trust the introducer; players are only introduced if they opted in (acceptIntroductions).
function introduce(w, id, body) {
  const a = w.actors[id];
  const [, b] = pair(w, id, body.other);
  const [, c] = pair(w, id, body.to);
  if (b.id === c.id) refuse('self', 'Choose two different people');
  if ([a, b, c].some(x => isMinor(w, x))) refuse('minor', 'Introductions are between adults');
  if (hiddenHeirs(w, b.id).has(c.id) || hiddenHeirs(w, c.id).has(b.id) || blocked(w, b, c)) refuse('unavailable', 'That introduction is not possible');
  for (const x of [b, c]) {
    if (isPlayer(x) && x.socialPreferences?.acceptIntroductions !== true) refuse('consent', `${displayName(w, x)} has not agreed to be introduced`);
    if (socialTrust(x, id) < INTRODUCER_TRUST) refuse('trust', `${displayName(w, x)} does not trust you enough to accept your introduction`);
  }
  if (bond(b, c.id) === 'rival' || bond(c, b.id) === 'rival') refuse('rival', `${displayName(w, b)} and ${displayName(w, c)} are rivals`);
  if ((b.travelContacts?.[c.id]?.meetings ?? 0) > 0) refuse('duplicate', `${displayName(w, b)} and ${displayName(w, c)} already know each other`);
  const warmth = Math.floor((socialTrust(b, id) + socialTrust(c, id)) / 2 * .6);
  for (const [x, y] of [[b, c], [c, b]]) if (socialTrust(x, y.id) < warmth) adjustTrust(w, x.id, y.id, warmth - socialTrust(x, y.id));
  rememberMeeting(w, b.id, c.id, 'introduction');
  adjustTrust(w, b.id, id, 1); adjustTrust(w, c.id, id, 1);
  return {status: 'introduced', trust: warmth + 2};
}

export function relationshipPreference(w, id, body = {}) {
  const a = w.actors[id];
  if (!a?.alive || typeof body.acceptIntroductions !== 'boolean') refuse('preference', 'Invalid preference');
  (a.socialPreferences ??= {}).acceptIntroductions = body.acceptIntroductions;
  return a.socialPreferences;
}

export function relationshipTick(w) {
  const s = society(w).relationships;
  if (s.lastDay === w.day) return;
  s.lastDay = w.day;
  for (const r of Object.values(s.requests)) {
    if (r.status === 'pending' && (r.expires < w.day || !w.actors[r.from]?.alive || !w.actors[r.to]?.alive)) r.status = 'expired';
    if (r.status !== 'pending' && w.day - r.day > 60) delete s.requests[r.id];
  }
}

// Private view: only the viewer's own bonds and requests addressed to or from them.
export function relationshipView(w, id) {
  const a = w.actors[id], hidden = hiddenHeirs(w, id);
  const bonds = Object.entries(a?.relationships ?? {}).filter(([o, r]) => r.bond && !hidden.has(o)).map(([o, r]) => ({other: o, name: w.actors[o]?.name ?? null,
    bond: r.bond, since: r.since ?? null, acknowledged: r.acknowledged === true, trust: Math.round(socialTrust(a, o))}));
  const requests = Object.values(society(w).relationships.requests).filter(r => r.status === 'pending' && (r.from === id || r.to === id))
    .map(r => ({id: r.id, direction: r.from === id ? 'sent' : 'received', other: r.from === id ? r.to : r.from, name: w.actors[r.from === id ? r.to : r.from]?.name ?? null, expires: r.expires}));
  return {bonds, requests, preferences: {acceptIntroductions: a?.socialPreferences?.acceptIntroductions === true}};
}

// Public view of someone else: only friendships BOTH people acknowledged; never rivalries, trust,
// gifts or requests; never protected heirs.
export function publicRelationships(w, viewerId, targetId) {
  const t = w.actors[targetId], hidden = hiddenHeirs(w, viewerId);
  if (!t?.alive || hidden.has(targetId)) return {friends: []};
  const friends = Object.entries(t.relationships ?? {}).filter(([o, r]) => r.bond === 'friend' && r.acknowledged === true &&
    w.actors[o]?.relationships?.[targetId]?.bond === 'friend' && w.actors[o].relationships[targetId].acknowledged === true && !hidden.has(o) && !isMinor(w, w.actors[o]))
    .map(([o]) => ({id: o, name: w.actors[o].name}));
  return {friends};
}
