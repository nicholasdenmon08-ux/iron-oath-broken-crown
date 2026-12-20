// Regional architectural standards for the six kingdoms: the production brief every 3D master, bake and Merlin
// request follows. Pure data. It extends regional-styles.js (palettes, wall/roof weights, vegetation, defences) with
// what a modeller needs: wall and roof construction, where each material may appear and why, signature details,
// what is out of character, ground materials and the bake lighting. Human-readable twin: docs/regional-architecture.md.
// Art made to these standards is still engine art pending Rowan/Merlin review; this file approves nothing.
import {STYLES, KINGDOMS, PROJECTION} from './regional-styles.js';

const S = o => Object.freeze(o);
// Shared bake light: PROJECTION's sun (azimuth 225, elevation 40). Warm direct light, a restrained sky fill, AgX.
export const BAKE_LIGHT = S({sunAzimuth: PROJECTION.light.azimuthDegrees, sunElevation: PROJECTION.light.elevationDegrees, view: 'AgX, Medium High Contrast', shadows: 'separate shadow-catcher sprite per asset; never painted into the colour sprite'});

export const ARCHITECTURE = S({
  Westmark: S({
    character: 'Wind-swept granite coast. Mass and weather: thick granite walls, small deep windows, heavy slate, low eaves.',
    walls: S({
      whitewash: 'lime whitewash over granite rubble; flakes at the base and corners, damp-darkened toward the ground, rain streaks',
      stone: 'bare granite: rubble for cottages, walls and farm buildings; coursed ashlar for chapel, keep, hall and library',
      timber: 'only on the upper storey of a few merchant houses above a granite ground floor (the design data frames ~3% of houses in timber)',
    }),
    roofs: S({
      slate: 'heavy blue-grey slate, laid course by course, mossy and lichened; the default on every civic building and most houses',
      thatch: 'weathered grey-gold thatch only on poorer one- and two-storey cottages the simulation thatched (~17% of houses); never on civic buildings',
      conical: 'slated cones on drum towers and keep turrets; spires slated',
      flat: 'lead behind a crenellated parapet on the keep',
    }),
    palette: S({granite: ['#8a8580', '#8c8984', '#76787a'], whitewash: ['#dedad0', '#e8e6de'], slate: ['#36393d', '#4e5156', '#62615c'], trims: STYLES.Westmark.trims, mortar: '#7e776a'}),
    signature: ['blue (or occasional red) shutters', 'sea-pink window boxes', 'chimneys with drip course, lead flashing and clay pots', 'dry-stone garden walls with coping stones',
      'creels, nets and crates by fisher cottages and the harbour', 'whitewashed harbour light', 'granite sea wall with crenellations and drum towers', 'washing lines in the wind'],
    outOfCharacter: ['red clay tile', 'jettied timber-framed streets', 'stucco or bright plaster colours', 'thatch on civic buildings', 'palms or cypress'],
    vegetation: S({...STYLES.Westmark.vegetation, understorey: ['gorse with yellow flowers', 'rough grass tufts', 'sea pinks', 'ivy on north and east walls']}),
    ground: ['packed earth lanes with ruts and pebbles', 'granite setts in the market plaza', 'muddy verges', 'rough grass', 'slush and snow in winter'],
    light: S({sun: '#ffe6c8', skyFill: 'Nishita sky multiplied toward #ffeedd (no cool lilac fill)', engineGrade: '#ffe9c8'}),
    // How the HD kit picks a house sprite: by the game's own design traits (design.material, design.roofMat).
    houseTraits: S([
      S({material: 'whitewash', roof: 'slate', share: 'most houses', variants: 3}),
      S({material: 'stone', roof: 'slate', share: 'fisher and farm cottages', variants: 2}),
      S({material: 'stone', roof: 'thatch', share: 'poorer cottages', variants: 1}),
      S({material: 'whitewash', roof: 'thatch', share: 'poorer cottages', variants: 1}),
      S({material: 'timber', roof: 'slate', share: 'merchant upper storeys only', variants: 1}),
    ]),
  }),
  Ashford: S({
    character: 'Prosperous royal heartland. Warm, ordered, busy: timber-framed lime-washed houses on stone footings, gardens and orchards.',
    walls: S({timber: 'close-studded or square-panel oak framing with curved braces over lime-washed wattle and daub', stone: 'honey limestone for church, keep, hall and footings', plaster: 'lime plaster in cream, ochre and pink washes'}),
    roofs: S({thatch: 'thick combed wheat-reed thatch with patterned ridges', tile: 'red clay peg tile, mossy on north slopes', slate: 'only on a few civic buildings'}),
    palette: S({timber: STYLES.Ashford.timber, plaster: STYLES.Ashford.plaster, tile: STYLES.Ashford.tile, thatch: STYLES.Ashford.thatch, stone: STYLES.Ashford.stone}),
    signature: ['jettied upper storeys on market streets', 'hanging signs', 'herb and kitchen gardens', 'hedged fields and orchards', 'parish church with square tower', 'red and gold heraldry'],
    outOfCharacter: ['bare granite cottages', 'flat roofs', 'tarred log walls', 'palms'],
    vegetation: S({...STYLES.Ashford.vegetation, understorey: ['hedgerows', 'cottage flowers', 'orchard grass']}),
    ground: ['rutted brown lanes', 'cobbled market square', 'lush meadow', 'hedge-bounded wheat strips'],
    light: S({sun: '#ffe4bc', skyFill: 'warm summer sky', engineGrade: STYLES.Ashford.light.grade}),
  }),
  Yamamah: S({
    character: 'Desert realm of oases and caravans: thick sun-baked mudbrick and sandstone, deep shade, courtyards, very few openings to the sun.',
    walls: S({mudbrick: 'rendered mudbrick with rounded corners and erosion at the base, timber beam ends (vigas) projecting', sandstone: 'dressed sandstone for palaces, gates and civic halls'}),
    roofs: S({flat: 'flat roofs with low parapets and roof terraces, water spouts', dome: 'plastered domes on wealthy and civic buildings'}),
    palette: S({plaster: STYLES.Yamamah.plaster, stone: STYLES.Yamamah.stone, timber: STYLES.Yamamah.timber}),
    signature: ['horseshoe-arched gateways', 'carved wooden screens', 'shaded courtyards with pools', 'awnings and canopies', 'date palms and irrigated garden channels', 'caravanserai'],
    outOfCharacter: ['pitched roofs', 'thatch or slate', 'timber framing', 'lush lawns'],
    vegetation: S({...STYLES.Yamamah.vegetation, understorey: ['dry scrub', 'irrigated garden beds']}),
    ground: ['packed pale sand', 'stone-paved courts', 'irrigation channels', 'dust'],
    light: S({sun: '#ffd8a0', skyFill: 'hot pale sky', engineGrade: STYLES.Yamamah.light.grade}),
  }),
  Northreach: S({
    character: 'Mountain north of pine and frost: dark tarred timber on fieldstone, steep roofs for snow, carved gables, longhalls.',
    walls: S({log: 'tarred horizontal logs with notched corners', stone: 'grey fieldstone footings and lower storeys', timber: 'dark plank gables with carved bargeboards'}),
    roofs: S({shingle: 'steep split-wood shingle', slate: 'dark slate on stone buildings', snow: 'heavy snow load most of the year'}),
    palette: S({timber: STYLES.Northreach.timber, stone: STYLES.Northreach.stone, slate: STYLES.Northreach.slate, shingle: STYLES.Northreach.shingle}),
    signature: ['carved dragon or wolf gable ends', 'stone longhalls', 'woodpiles under the eaves', 'turf on outbuildings', 'snow fences', 'white wolf heraldry'],
    outOfCharacter: ['whitewash', 'red tile', 'shallow roofs', 'palms', 'flower boxes in winter'],
    vegetation: S({...STYLES.Northreach.vegetation, understorey: ['juniper', 'heather', 'snow']}),
    ground: ['frozen rutted earth', 'stone flags at the hall', 'snow most of the year', 'meltwater mud'],
    light: S({sun: '#ffe8d0', skyFill: 'cold blue fill allowed (the one kingdom where it is in character)', engineGrade: STYLES.Northreach.light.grade}),
  }),
  Valewood: S({
    character: 'Forest kingdom of oak and hazel: log and plank halls under mossy shingles, carved posts, clearings and coppices.',
    walls: S({log: 'round oak logs, moss in the joints', timber: 'vertical plank and post walls with carved posts', stone: 'only for footings and a few hearths'}),
    roofs: S({shingle: 'mossy wooden shingles, often green with moss', thatch: 'rough heather or straw thatch on cottages'}),
    palette: S({timber: STYLES.Valewood.timber, shingle: STYLES.Valewood.shingle, thatch: STYLES.Valewood.thatch}),
    signature: ['carved oak posts and lintels', 'herb gardens and beehives', 'coppice stacks and charcoal clamps', 'walkways between trees', 'golden oak heraldry'],
    outOfCharacter: ['granite', 'slate on cottages', 'whitewash', 'red tile'],
    vegetation: S({...STYLES.Valewood.vegetation, understorey: ['ferns', 'bracken', 'hazel coppice', 'bluebells in spring']}),
    ground: ['leaf-litter paths', 'root-crossed earth', 'mossy clearings', 'plank walkways over mud'],
    light: S({sun: '#ffeccc', skyFill: 'green-filtered forest light', engineGrade: STYLES.Valewood.light.grade}),
  }),
  Dunmere: S({
    character: 'Fen and river country: reed-thatched cottages raised on plinths and stilts, wattle and daub, mills and boardwalks.',
    walls: S({wattle: 'wattle and daub panels, ochre-grey daub', timber: 'simple post frames, tarred at the base', stone: 'only for mills, bridges and plinths'}),
    roofs: S({reed: 'thick water-reed thatch, low eaves', thatch: 'straw thatch on poorer sheds', slate: 'rare, on the mill or reeve hall'}),
    palette: S({plaster: STYLES.Dunmere.plaster, timber: STYLES.Dunmere.timber, reed: STYLES.Dunmere.reed}),
    signature: ['stilts and raised plinths', 'watermills and sluices', 'boardwalks and punts', 'eel traps and drying racks', 'heron heraldry'],
    outOfCharacter: ['high stone walls', 'slate-roofed streets', 'dry ground everywhere'],
    vegetation: S({...STYLES.Dunmere.vegetation, understorey: ['reed beds', 'sedge', 'osier willows']}),
    ground: ['wet meadow', 'mud with standing water', 'boardwalks', 'gravel hards by the river'],
    light: S({sun: '#fff0d8', skyFill: 'soft misty fill', engineGrade: STYLES.Dunmere.light.grade}),
  }),
});

// Checks a standard against regional-styles.js: every kingdom present, and the wall/roof materials named here are
// the ones STYLES weights (plus the construction-only roof notes conical/flat/dome/snow).
export function validateArchitecture(a = ARCHITECTURE) {
  const errs = [];
  for (const k of KINGDOMS) {
    const s = a[k], st = STYLES[k]; if (!s) { errs.push(k + ': missing'); continue; }
    for (const m of Object.keys(st.walls)) if (!s.walls[m]) errs.push(k + ': wall material ' + m + ' has no standard');
    for (const m of Object.keys(st.roofs)) if (!s.roofs[m]) errs.push(k + ': roof material ' + m + ' has no standard');
    for (const m of Object.keys(s.walls)) if (!(m in st.walls)) errs.push(k + ': wall ' + m + ' is not in regional-styles');
    for (const m of Object.keys(s.roofs)) if (!(m in st.roofs) && !['conical', 'flat', 'dome', 'snow'].includes(m)) errs.push(k + ': roof ' + m + ' is not in regional-styles');
    if (!(s.signature?.length >= 4) || !(s.outOfCharacter?.length >= 2) || !s.ground?.length || !s.light?.sun) errs.push(k + ': signature, outOfCharacter, ground and light required');
  }
  return errs;
}
