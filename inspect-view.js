// Atlas inspection (Phase II): what one viewer may legitimately know about a place or an army, for the
// illustrated inspection panel. Everything is read from simulation state; nothing is invented.
//
// Knowledge rules (the same fog of war as the live atlas, visibility.js):
// - Public: names, type, kingdom, realm, ruler and lord of record, heraldry, terrain, culture, season, the
//   buildings of a town, and what travelling there costs.
// - Observed (your own region or regions you hold): prosperity, unrest, loyalty, fortifications, garrison
//   strength band, sieges, armies present.
// - Your own army: everything (composition, supplies, morale, officers, orders, route).
// - Another army: commander, allegiance, a strength band, and its visible orders; exact numbers only from a
//   court intelligence report made in the last 7 days.
// Minors and concealed heirs are never named.
import {observedRegions} from './visibility.js';
import {hiddenHeirs} from './heir-privacy.js';
import {heraldryOf, houseOf, visibleAppearance} from './appearance.js';
import {hospitality, profileOf, publicKnowledge, prosperity, travelEstimate, encampmentAt, lastVisit, SETTLEMENT_TYPES} from './settlement-view.js';
import {armyMovementView} from './army-movement.js';
import {strengthLabel, hashString} from './atlas-live.js';
import {atlasSight, armySight, destinationKnown} from './atlas-sight.js';
import {WARDROBE} from './apparel.js';
import {itemFame} from './tactical/heirlooms.js';

export const INSPECT_VERSION = 1;
const INTEL_DAYS = 7;
const word = s => String(s ?? '').replace(/_/g, ' ');
const fortLabel = f => f == null ? null : f >= 80 ? 'formidable walls' : f >= 60 ? 'strong walls' : f >= 40 ? 'stout defences' : f >= 20 ? 'light defences' : 'barely defended';
const moraleLabel = m => m >= 80 ? 'eager' : m >= 60 ? 'steady' : m >= 40 ? 'wavering' : 'close to breaking';
const titled = (w, id, hidden) => { const a = w.actors[id]; return a?.alive && !(a.age < 18) && !hidden.has(id) ? a : null; };
const houseName = h => h ? 'House ' + h.replace(/^./, c => c.toUpperCase()) : null;

function person(w, a, viewerId) {
  if (!a) return null;
  const arms = heraldryOf(w, a), liege = w.fealty?.[a.id]?.lord, l = liege && w.actors[liege]?.alive ? w.actors[liege] : null;
  return {id: a.id, name: a.name, self: a.id === viewerId, house: houseName(houseOf(a, w)), arms, liege: l && !(l.age < 18) ? l.name : null, rank: a.rank ?? 0};
}
const realmOf = (w, regionId) => { const r = w.regions[regionId]; return r ? {id: r.realm ?? null, region: r.name, ruler: w.actors[r.owner]?.alive ? w.actors[r.owner].name : null} : null; };
const intel = (w, viewerId, targetId) => { const r = w.court?.reports?.[viewerId + ':' + targetId]; return r?.success && w.day - r.day <= INTEL_DAYS ? {soldiers: r.soldiers, day: r.day} : null; };
const atWar = (w, a, b) => a !== b && w.treaties?.[[a, b].sort().join(':')] === 'war';

export function inspectPlace(w, viewerId, placeId) {
  const viewer = w.actors[viewerId], g = w.geography?.places ?? {};
  let place = g[placeId];
  if (!place && w.regions[placeId]) place = g[placeId] ?? {id: placeId, name: w.regions[placeId].name, type: 'kingdom', region: placeId};
  if (!place) throw Error('Unknown place');
  const town = place.parent && !SETTLEMENT_TYPES.includes(place.type) && place.type !== 'kingdom' && SETTLEMENT_TYPES.includes(g[place.parent]?.type) ? g[place.parent] : place;
  const region = w.regions[town.region], hidden = hiddenHeirs(w, viewerId), seen = observedRegions(w, viewerId).has(town.region);
  const lordId = town.owner ?? region.owner, lord = titled(w, lordId, hidden), ruler = titled(w, region.owner, hidden);
  const pub = town.type === 'kingdom' ? null : publicKnowledge(w, viewerId, town);
  const out = {version: INSPECT_VERSION, kind: 'place', day: w.day, observed: seen,
    place: {id: town.id, name: town.name, type: town.type, terrain: town.terrain ?? null, building: town !== place ? {id: place.id, name: place.name, type: place.type} : null},
    kingdom: {id: region.id, name: region.name, culture: region.culture ?? region.name, climate: region.climate ?? null, season: region.weather?.season ?? region.season ?? null},
    allegiance: {ruler: ruler ? person(w, ruler, viewerId) : null, lord: lord && lord.id !== ruler?.id ? person(w, lord, viewerId) : null, holdsIt: lordId === viewerId},
    profile: town.type === 'kingdom' ? null : profileOf(w, town),
    establishments: Object.values(g).filter(p => p.parent === town.id && !SETTLEMENT_TYPES.includes(p.type) && p.type !== 'kingdom').map(p => ({id: p.id, name: p.name, type: p.type})),
    figures: pub?.figures ?? [], specialisations: pub?.specialisations ?? [],
    travel: town.type === 'kingdom' ? null : travelEstimate(w, viewerId, town),
    here: w.exploration?.locations?.[viewerId] === place.id || w.exploration?.locations?.[viewerId] === town.id,
    lastVisit: seen ? null : lastVisit(w, viewerId, town.id)};
  if (town.type === 'religious') { // a monastery: its community, worship, study and hospitality (public)
    const h = hospitality(w, viewerId, town);
    out.religious = {faith: region.faith ?? region.religion ?? null, house: (profileOf(w, town)?.civic ?? []).map(([, n]) => n),
      offers: ['Worship and rites in the abbey church', 'Study in the scriptorium (2 gold)', 'Meals (2 gold) and beds (3 gold) at the guest house'],
      nearestTavern: h.nearestTavern ? {name: h.nearestTavern.name, town: h.nearestTavern.town, days: h.nearestTavern.days} : null};
  }
  if (seen) {
    const garrison = Object.values(w.actors).filter(a => a?.alive && a.soldiers > 0 && a.regionId === town.region && !w.travel?.[a.id] && (a.realm === region.realm || a.id === region.owner));
    const total = garrison.reduce((s, a) => s + a.soldiers, 0), siege = encampmentAt(w, town);
    out.condition = {prosperity: prosperity(region), unrest: region.unrest ?? null, loyalty: region.loyalty ?? null, weather: region.weather?.condition ?? null, travel: region.weather?.travel ?? null};
    out.defences = {fortification: region.fortification ?? null, label: fortLabel(region.fortification), garrison: total ? strengthLabel(total) : 'no standing force', siege: siege ? {besieger: siege.besieger, progress: siege.progress, tactic: siege.tactic} : null};
  } else out.notice = 'Live conditions, defences and garrisons are known only for your own region and lands you hold. Travel or send for news to learn more.';
  return out;
}

export function inspectArmy(w, viewerId, actorId) {
  const a = w.actors[actorId], viewer = w.actors[viewerId];
  if (!a?.alive || !(a.soldiers > 0) || w.warLedger?.captives?.[a.id]) throw Error('No army there');
  // The same sight rules as the live atlas (atlas-sight.js): own, allied, or in an observed region now.
  const own = actorId === viewerId, march = w.travel?.[actorId], sight = atlasSight(w, viewerId), vis = armySight(w, sight, a);
  if (!vis) throw Error('Not visible');
  const knownDest = march && destinationKnown(sight, vis.relation, march.destination);
  const hidden = hiddenHeirs(w, viewerId), commander = titled(w, actorId, hidden), regionName = r => w.regions[r]?.name ?? r;
  const camp = w.encampments?.[actorId], place = id => w.geography?.places?.[id]?.name ?? regionName(id);
  const orders = march && !knownDest ? {kind: 'march', to: null, toId: null, arrivalDay: null, daysRemaining: null, road: null}
    : march ? {kind: 'march', to: regionName(march.destination), toId: march.destination, arrivalDay: march.due, daysRemaining: Math.max(0, march.due - w.day),
      road: own && march.route ? {length: march.route.length, legs: march.route.edges?.length ?? 0} : null}
    : camp ? {kind: 'camp', at: place(camp.place), since: camp.since, delegatedTo: own && camp.delegate ? w.actors[camp.delegate.officer]?.name ?? null : undefined}
    : {kind: 'hold', at: regionName(a.regionId)};
  const out = {version: INSPECT_VERSION, kind: 'army', day: w.day, own,
    commander: commander ? person(w, commander, viewerId) : {name: 'A commander whose name is not known to you', arms: null},
    allegiance: {realm: a.realm ?? null, region: regionName(a.regionId), hostile: !own && atWar(w, viewer.regionId, a.regionId), allied: vis.relation === 'allied'},
    // The commander as they would be seen in person (same rule as /appearance); null when they could not be.
    commanderLook: commander ? (() => { try { return visibleAppearance(w, viewerId, commander.id); } catch { return null; } })() : null,
    strength: {label: strengthLabel(a.soldiers)}, orders, location: {region: a.regionId, regionName: regionName(a.regionId)}};
  if (own) {
    const perDay = Math.max(1, Math.ceil(a.soldiers / 3)), worn = Object.entries(a.equipment ?? {}).map(([slot, itemId]) => { const item = a.items?.[itemId], fame = item ? itemFame(item).tier : 'ordinary', base = WARDROBE[item?.type]?.name ?? word(item?.type);
      return {slot, id: itemId, fame, name: base && fame !== 'ordinary' ? '\u2726 ' + base + ' (' + fame + ')' : base}; }).filter(x => x.name); // \u2726 marks an earned, storied item
    out.strength = {...out.strength, soldiers: a.soldiers, composition: Object.entries(a.army ?? {}).filter(([, n]) => n > 0).map(([type, n]) => ({type: word(type), count: n}))};
    out.supplies = {food: a.food ?? 0, perDay, days: Math.floor((a.food ?? 0) / perDay), gold: a.gold ?? 0};
    out.morale = {value: a.morale ?? 70, label: moraleLabel(a.morale ?? 70)};
    out.commanderGear = worn;
    out.officers = Object.values(w.battleCommand?.officers ?? {}).filter(o => o.lord === actorId && o.status === 'active' && w.actors[o.officer]?.alive).map(o => ({id: o.officer, name: w.actors[o.officer].name}));
    out.movement = armyMovementView(w, actorId);
  } else {
    const report = intel(w, viewerId, actorId);
    if (report) out.strength = {...out.strength, soldiers: report.soldiers, reportedDay: report.day};
    out.notice = report ? 'Numbers from your court\u2019s report of day ' + report.day + '.' : 'Exact numbers, supplies and morale are unknown. A court intelligence report would reveal its numbers.';
  }
  return out;
}

// Caravans and ships: real trade shipments (w.routes) seen on the atlas. Owner and cargo size are private
// commercial information: shown only to the shipper. Others see the good, the route and progress.
export function inspectConvoy(w, viewerId, convoyId) {
  const seen = observedRegions(w, viewerId);
  const entry = Object.entries(w.routes ?? {}).find(([k]) => 'trade-' + hashString(k).toString(36) === convoyId);
  if (!entry) throw Error('Not visible');
  const [, t] = entry;
  const own = t.id === viewerId;
  if (t.status !== 'traveling' || !(own || (seen.has(t.from) && seen.has(t.to)))) throw Error('Not visible');
  const sea = t.mode === 'sea', rname = id => w.regions[id]?.name ?? id;
  return {version: INSPECT_VERSION, kind: 'convoy', day: w.day, own, convoy: {id: convoyId, type: sea ? 'ship' : 'caravan', good: t.good,
    from: {id: t.from, name: rname(t.from)}, to: {id: t.to, name: rname(t.to)}, eta: Math.max(0, t.due - w.day), progress: Math.max(0, Math.min(1, 1 - (t.due - w.day) / 3)),
    quantity: own ? t.quantity ?? null : null, value: own ? t.value ?? t.price ?? null : null,
    shipper: own ? 'Your shipment' : (w.regions[t.from]?.name ? 'Merchants of ' + w.regions[t.from].name : 'Merchants')},
    notice: own ? null : 'Who owns the cargo and how much it carries are the merchants’ own business.'};
}

export function inspect(w, viewerId, {kind, id}) {
  if (kind === 'convoy') return inspectConvoy(w, viewerId, id);
  if (kind === 'place') return inspectPlace(w, viewerId, id);
  if (kind === 'army') return inspectArmy(w, viewerId, id);
  throw Error('Unknown inspection');
}
