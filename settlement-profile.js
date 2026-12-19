// Universal settlement profile: one declared table turns a canonical place (type, terrain, culture,
// resources) into the plan rules the renderer uses. Every settlement in every kingdom goes through here;
// nothing is Ashford-specific. Pure and deterministic: it reads only canonical geography, so a remote
// viewer learns nothing from the layout that is not public, and saves, ownership and identities are untouched.
//
// Live state (prosperity, unrest, sieges) changes how a settlement looks only through the observation
// tiers in settlement-view.js; it never moves buildings, so layouts stay identical across visits and restarts.

export const CATEGORIES = Object.freeze({
  city: {label: 'city', civic: [['market', 'Market square'], ['hall', 'Town hall'], ['chapel', 'Chapel'], ['smithy', 'Smithy'], ['stable', 'Stables'], ['well', 'Well']], houses: 24, walls: 'curtain', fields: .55, woods: .5},
  fiefdom: {label: 'manor estate', civic: [['hall', 'Manor hall'], ['market', 'Market'], ['chapel', 'Chapel'], ['stable', 'Stables'], ['smithy', 'Smithy'], ['well', 'Well']], houses: 12, walls: 'enclosure', fields: .9, woods: .7},
  fortress: {label: 'castle', civic: [['keep', 'Keep'], ['barracks', 'Barracks'], ['stable', 'Stables'], ['smithy', 'Armoury'], ['well', 'Cistern']], houses: 5, walls: 'curtain', fields: .35, woods: .9},
  village: {label: 'village', civic: [['market', 'Village green'], ['chapel', 'Chapel'], ['smithy', 'Smithy'], ['well', 'Well']], houses: 11, walls: null, fields: 1, woods: 1},
  religious: {label: 'monastery', civic: [['chapel', 'Abbey church'], ['hall', 'Cloister'], ['library', 'Scriptorium'], ['stable', 'Guest house'], ['well', 'Well']], houses: 6, walls: 'precinct', fields: .8, woods: .8},
});
export const SUPPORTED = Object.freeze(Object.keys(CATEGORIES));

// Terrain shapes every category the same way in every kingdom.
export const TERRAIN = Object.freeze({
  coast: {water: 'sea', port: true, label: 'port'},
  river: {water: 'river', mill: true, label: 'river'},
  mountains: {terraces: true, stone: true, label: 'highland'},
  forest: {woods: 1.6, label: 'forest'},
  farmland: {fields: 1.4, woods: .5, label: 'farmland'},
  plains: {label: 'plains'},
});

const CAPITAL = /-p0-c0-f0-city$/; // the first city of the first province: treated as the kingdom's seat until canon names a capital

export function settlementProfile(place, inherited = place?.resources) {
  const base = CATEGORIES[place?.type];
  if (!base) return null;
  const t = TERRAIN[place.terrain] ?? TERRAIN.plains, capital = place.type === 'city' && CAPITAL.test(place.id);
  const civic = [...base.civic];
  if (t.port && ['city', 'village', 'fiefdom', 'fortress'].includes(place.type)) civic.push(['harbour', place.type === 'village' ? 'Fishing quay' : 'Harbour']);
  if (t.mill && place.type !== 'fortress') civic.push(['mill', 'Watermill']);
  if (capital) civic.push(['keep', 'Royal keep']);
  const resources = inherited ?? [];
  return {
    category: capital ? 'capital' : place.type, label: capital ? 'capital' : base.label, terrain: place.terrain ?? 'plains', terrainLabel: t.label,
    civic, houses: base.houses + (capital ? 8 : 0), walls: base.walls, water: t.water ?? null, port: !!t.port, mill: !!t.mill, terraces: !!t.terraces,
    fields: base.fields * (t.fields ?? 1), woods: base.woods * (t.woods ?? 1), stoneHeavy: !!t.stone || place.type === 'fortress',
    resources,
    // Countryside from canonical resources only (grain, horses, iron, stone, fish, wood, herbs, salt, wool):
    // no orchards or vineyards are drawn because the simulation has no such produce.
    countryside: {arable: resources.includes('grain') || t.fields > 1, pasture: resources.includes('horses') || resources.includes('wool'), sheep: resources.includes('wool'), horses: resources.includes('horses'),
      timber: resources.includes('wood'), quarry: resources.includes('stone'), mine: resources.includes('iron'), fishing: resources.includes('fish') || !!t.port, herbs: resources.includes('herbs'), salt: resources.includes('salt')},
  };
}
