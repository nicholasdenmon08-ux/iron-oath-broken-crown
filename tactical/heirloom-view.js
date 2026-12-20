// What a viewer may learn about famous items: their own; an item worn by someone they can see in person; their
// family's heirlooms; and the Grand Library's armoury roll of storied arms. Verified history and what is only
// said of an item are kept apart. Protected heirs are never named, and minors are named only to themselves
// and their parents (heir-privacy.js rules).
import {itemChronicle, itemFame, notable, combatRecord, itemEpithet} from './heirlooms.js';
import {hiddenHeirs} from '../heir-privacy.js';
import {visibleAppearance} from '../appearance.js';
import {WARDROBE} from '../apparel.js';

const TIERS = ['ordinary', 'heirloom', 'storied', 'renowned', 'legendary'];
function namer(w, viewerId) {
  const hidden = hiddenHeirs(w, viewerId), viewer = w.actors[viewerId];
  return id => {
    if (!id) return null;
    if (hidden.has(id)) return 'a protected heir';
    const a = w.actors[id]; if (!a) return 'an owner of whom no record survives';
    if ((a.age ?? 18) < 18 && id !== viewerId && !(a.parentIds ?? []).includes(viewerId) && !(viewer?.parentIds ?? []).some(p => (a.parentIds ?? []).includes(p))) return 'a young member of the house';
    return a.name ?? id;
  };
}
const itemName = i => i.name ?? WARDROBE[i.type]?.name ?? String(i.type ?? 'item').replace(/_/g, ' ');

export function describeItem(w, viewerId, ownerId, item) {
  const c = itemChronicle(item), name = namer(w, viewerId);
  return {id: c.id, name: itemName(item), type: item.type, fame: c.fame, holder: name(ownerId), creator: name(c.creator), owners: c.owners.map(name), wielders: c.wielders.map(name),
    battles: c.battles.map(b => ({...b, name: w.tactical?.history?.find(h => h.id === b.battleId)?.title ?? 'a battle', placeName: w.geography?.places?.[b.place]?.name ?? null})),
    confirmedPersonalKills: c.confirmedPersonalKills, kills: c.kills.map(k => ({day: k.day, opponent: name(k.opponent), battle: w.tactical?.history?.find(h => h.id === k.battleId)?.title ?? 'a battle'})),
    deeds: c.deeds.map(d => ({day: d.day, deed: d.deed, by: name(d.wielder)})), repairs: c.repairs, damage: c.damage, captures: c.captures, losses: c.losses, recoveries: c.recoveries, durability: c.durability,
    verified: c.history.map(e => ({day: e.day ?? null, event: e.event, owner: name(e.owner), from: e.from ? name(e.from) : undefined, outcome: e.outcome, deed: e.deed, opponent: e.opponent ? name(e.opponent) : undefined})),
    said: c.legends.map(l => ({claim: l.claim, source: l.source, day: l.day, status: 'unverified: told, not recorded'})),
    // Round 2: verified combat statistics, each wielder's own share, and the line of keepers (names privacy-filtered).
    record: (r => ({battles: r.battles, victories: r.victories, defeats: r.defeats, undecided: r.undecided, confirmedKills: r.confirmedKills, bestedInSingleCombat: r.bestedInSingleCombat, lostSingleCombats: r.lostSingleCombats, generations: r.generations,
      wielders: r.wielders.map(x => ({name: name(x.id), battles: x.battles, victories: x.victories, kills: x.kills, bested: x.bested, first: x.first, last: x.last})), line: r.line.map(l => ({event: l.event, owner: name(l.owner), day: l.day})), documented: true}))(combatRecord(item)),
    epithet: itemEpithet(item)};
}

// One item: the viewer's own, or one worn by someone the viewer can see in person.
export function heirloomView(w, viewerId, ownerId, itemId) {
  const owner = w.actors[ownerId], item = owner?.items?.[itemId];
  if (!item) throw Error('Not visible');
  if (ownerId !== viewerId) {
    visibleAppearance(w, viewerId, ownerId); // throws when the owner cannot be seen in person
    if (!Object.values(owner.equipment ?? {}).includes(itemId)) throw Error('Not visible');
  }
  return describeItem(w, viewerId, ownerId, item);
}

// The family's notable possessions: the viewer, their living parents, children and siblings.
export function houseHeirlooms(w, viewerId) {
  const a = w.actors[viewerId]; if (!a) throw Error('Unknown character');
  const kin = new Set([viewerId, ...(a.parentIds ?? [])]);
  for (const b of Object.values(w.actors)) if ((b.parentIds ?? []).some(p => kin.has(p) || p === viewerId)) kin.add(b.id);
  const hidden = hiddenHeirs(w, viewerId), out = [];
  for (const id of kin) { const b = w.actors[id]; if (!b?.alive || hidden.has(id)) continue; for (const item of Object.values(b.items ?? {})) if (notable(item)) out.push(describeItem(w, viewerId, id, item)); }
  return out.sort((x, y) => y.fame.score - x.fame.score || x.id.localeCompare(y.id)).slice(0, 30);
}

// The Grand Library's armoury roll: storied arms of living adults, as the keepers have recorded them. Holders
// who are protected heirs or minors are not shown at all.
export function armouryRoll(w, viewerId) {
  const hidden = hiddenHeirs(w, viewerId), out = [];
  for (const a of Object.values(w.actors)) {
    if (!a?.alive || (a.age ?? 0) < 18 || hidden.has(a.id)) continue;
    for (const item of Object.values(a.items ?? {})) { const f = itemFame(item); if (TIERS.indexOf(f.tier) >= TIERS.indexOf('storied')) out.push({id: item.id, name: itemName(item), holder: a.name, fame: f, battles: new Set((item.history ?? []).filter(e => e.event === 'battle').map(e => e.battleId)).size, said: (item.legends ?? []).length}); }
  }
  return out.sort((x, y) => y.fame.score - x.fame.score || x.id.localeCompare(y.id)).slice(0, 40);
}

export function heirloomRoute(w, viewerId, q) {
  const view = q.get('view') ?? 'house';
  if (view === 'item') return heirloomView(w, viewerId, q.get('owner') || viewerId, q.get('item') ?? '');
  if (view === 'roll') return {roll: armouryRoll(w, viewerId)};
  return {house: houseHeirlooms(w, viewerId)};
}
