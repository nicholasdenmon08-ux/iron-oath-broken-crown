// Persistent everyday identities for the people of the realm (mailbox task #4, people presentation).
//
// Where the generic names come from: world.js seedWorld() creates each kingdom's first hundred people as
// `${realm} inhabitant ${n}` and scale.js seedPopulation() the rest as `${kingdom} citizen ${n}`. Those are
// registry labels, not names: the simulation has no given or family name for them anywhere. Canonical and
// player characters (Lord Delmont, Ser Aldric McCray, the Westmark court, everyone who chose a name) keep the
// name they have.
//
// For a registry label this module derives a name from the person's id and kingdom: deterministic, computed
// and never stored, so saves are untouched, every viewer sees the same name, and the name survives restarts
// and migrations because the id does. The masculine or feminine given name agrees with the person's portrait
// (settlement-art.js portraitParams: a beard is drawn only for masculine names). A family name passes to
// children through parentIds (fixed at birth); marriage never changes a shown name, so a name is never re-rolled.
import {createHash} from 'node:crypto';
import {portraitParams} from './settlement-art.js';

export const NPC_IDENTITY_VERSION = 1;
export const REGISTRY_NAME = /^(.+) (inhabitant|citizen) (\d+)$/;
const hash = s => createHash('sha1').update(String(s)).digest().readUInt32BE(0) / 2 ** 32;
const pick = (list, key) => list[Math.floor(hash(key) * list.length)];

// Name pools by kingdom, in keeping with each kingdom's canon (docs/art-bible.md motifs; the canonical
// characters' own names: Westmark's Delmont, McCray, Stevenson and Humphreys, Northreach's Halvar Skold).
const POOLS = {
  Westmark: {m: ['Aldous', 'Bertram', 'Cedric', 'Edmund', 'Gareth', 'Godfrey', 'Hugh', 'Jasper', 'Lambert', 'Martin', 'Osric', 'Piers', 'Ralf', 'Roger', 'Simon', 'Tobias', 'Walter', 'Wystan', 'Anselm', 'Geoffrey'],
    f: ['Agnes', 'Alys', 'Avelina', 'Beatrix', 'Cecily', 'Edith', 'Emma', 'Isolde', 'Joan', 'Juliana', 'Mabel', 'Margery', 'Maud', 'Rohese', 'Sabine', 'Tamsin', 'Wenna', 'Elinor', 'Hawise', 'Petronel'],
    family: ['Ashby', 'Brennock', 'Carrow', 'Dunstan', 'Fennick', 'Gullane', 'Harrowgate', 'Kestle', 'Lanyon', 'Marlow', 'Penhale', 'Quayle', 'Rosewarne', 'Saltash', 'Tregarth', 'Vosper', 'Wherry', 'Coombe', 'Polglase', 'Trevail']},
  Ashford: {m: ['Alfred', 'Baldwin', 'Cuthbert', 'Denholm', 'Edgar', 'Harold', 'Ivo', 'Leofric', 'Norman', 'Oswin', 'Reynold', 'Stephen', 'Thurstan', 'Wilfred', 'Ambrose', 'Giles'],
    f: ['Aldith', 'Bertha', 'Clemence', 'Dulcie', 'Elfreda', 'Gunilda', 'Hilda', 'Ida', 'Leofrun', 'Millicent', 'Odela', 'Rosamund', 'Sybil', 'Wynflaed', 'Amice', 'Lettice'],
    family: ['Barley', 'Cropper', 'Fairfield', 'Furrow', 'Garner', 'Haywood', 'Mallory', 'Oakes', 'Plowright', 'Reeve', 'Stubbs', 'Thatcher', 'Wheatley', 'Yeoman', 'Crowne', 'Sheaf']},
  Northreach: {m: ['Arne', 'Bjorn', 'Einar', 'Gunnar', 'Halfdan', 'Ivar', 'Ketil', 'Leif', 'Orm', 'Ragnar', 'Sigurd', 'Torvald', 'Ulf', 'Vidar', 'Asger', 'Hakon'],
    f: ['Astrid', 'Bodil', 'Dagny', 'Eira', 'Freydis', 'Gudrun', 'Helga', 'Ingrid', 'Liv', 'Ragnhild', 'Sigrid', 'Solveig', 'Thora', 'Unn', 'Yrsa', 'Hild'],
    family: ['Frostad', 'Granlund', 'Hallberg', 'Isaksen', 'Kvale', 'Lunde', 'Moen', 'Nordby', 'Rime', 'Skarstad', 'Tindvik', 'Vinter', 'Fjell', 'Brekke', 'Haug', 'Storli']},
  Valewood: {m: ['Alder', 'Bramwell', 'Corwin', 'Dunstan', 'Elwin', 'Fenton', 'Hadrian', 'Linden', 'Merrick', 'Orrin', 'Rowe', 'Sylvan', 'Tamlin', 'Wendel', 'Ashley', 'Hollis'],
    f: ['Briony', 'Clover', 'Elowen', 'Fern', 'Hazel', 'Ivy', 'Linnet', 'Marigold', 'Nettie', 'Rowena', 'Sorrel', 'Tansy', 'Wren', 'Willa', 'Bryony', 'Laurel'],
    family: ['Ashgrove', 'Birchall', 'Copse', 'Dell', 'Elmstead', 'Greenleaf', 'Hazelton', 'Larkwood', 'Mossop', 'Oakshott', 'Rowan-Hale', 'Thornbury', 'Willowby', 'Woodward', 'Bracken', 'Holt']},
  Dunmere: {m: ['Aidan', 'Bran', 'Cormac', 'Declan', 'Eamon', 'Fergal', 'Kieran', 'Lorcan', 'Niall', 'Oran', 'Padraig', 'Ronan', 'Seamus', 'Tadhg', 'Colm', 'Donal'],
    f: ['Aine', 'Brigid', 'Clodagh', 'Deirdre', 'Eithne', 'Fionnuala', 'Grainne', 'Maeve', 'Muireann', 'Niamh', 'Orla', 'Roisin', 'Saoirse', 'Siobhan', 'Una', 'Ailbhe'],
    family: ['Fenwick', 'Marsh', 'Millward', 'Reedman', 'Sedgely', 'Wade', 'Carrick', 'Fallon', 'Moyle', 'Quinlan', 'Rushby', 'Tully', 'Waterhouse', 'Dunleavy', 'Mullan', 'Brack']},
  Yamamah: {m: ['Adil', 'Bashir', 'Faris', 'Hamid', 'Idris', 'Jabir', 'Kamal', 'Malik', 'Nasir', 'Qasim', 'Rashid', 'Salim', 'Tariq', 'Yusuf', 'Zayd', 'Harith'],
    f: ['Amira', 'Basma', 'Dalia', 'Farah', 'Hala', 'Jamila', 'Layla', 'Maryam', 'Nadia', 'Rania', 'Salma', 'Samira', 'Yasmin', 'Zahra', 'Lubna', 'Huda'],
    family: ['al-Wahid', 'ibn Saqr', 'al-Nakhla', 'al-Qafila', 'ibn Rashid', 'al-Ayn', 'ibn Hamdan', 'al-Hadi', 'ibn Tamim', 'al-Rimal', 'ibn Najm', 'al-Bustan', 'ibn Malik', 'al-Sahil', 'ibn Fadl', 'al-Wadi']},
};
const poolOf = kingdom => POOLS[kingdom] ?? POOLS.Westmark;

export const isRegistryName = name => REGISTRY_NAME.test(String(name ?? ''));
// The kingdom a registry label belongs to (its first words), else the actor's realm.
const kingdomOf = (w, a) => REGISTRY_NAME.exec(a?.name ?? '')?.[1] ?? a?.realm ?? w?.regions?.[a?.regionId]?.name ?? 'Westmark';
export const feminine = id => portraitParams(id).beard < 0 && hash('given:' + id) < .82;
// A body-shape hint for 3D presentation only (lane #27b; Rowan 7906410130: a neutral resolver). Only an attribute the
// generator itself seeded is used: a registry-labelled person's seeded reading, the same one their derived given name
// follows. Everyone else, named people included, is unknown: null, a neutral body. Never inferred from a beard, a
// title, a name, realm or ancestry. Presentation only: nothing here is stored or changes identity or world state.
export function figureHint(a) {
  if (!a?.id) return null;
  if (isRegistryName(a.name)) return feminine(a.id) ? 'feminine' : 'masculine';
  return null;
}

// The family a person belongs to: a parent with a registry label passes theirs down.
function familyRoot(w, a, depth = 0) {
  if (!a || depth > 4) return a?.id;
  const parent = (a.parentIds ?? []).map(id => w.actors?.[id]).find(p => p && isRegistryName(p.name));
  if (parent) return familyRoot(w, parent, depth + 1);
  return a.id; // a marriage never renames anyone: names stay as first shown (parentIds are fixed at birth)
}

function baseName(w, a) {
  const pool = poolOf(kingdomOf(w, a)), given = pick(feminine(a.id) ? pool.f : pool.m, 'given:' + a.id);
  return given + ' ' + pick(pool.family, 'family:' + familyRoot(w, a));
}
// Two people of one kingdom never share a name: the first (by id) keeps it, later ones take a byname, as
// medieval registers did. The index is rebuilt only when someone it does not know yet is asked for.
const BYNAMES = ['the Younger', 'of the Ford', 'the Fair', 'Longshanks', 'of the Hill', 'Redhand', 'the Quiet', 'Greycloak', 'of the Mill', 'the Tall', 'Blackthorn', 'of the Brook', 'the Steady', 'Ashcroft', 'of the Gate', 'the Bold'];
const indexes = new WeakMap();
function nameIndex(w, id) {
  const actors = w.actors ?? {}, old = indexes.get(actors);
  if (old?.names.has(id)) return old.names;
  const groups = new Map(), names = new Map();
  for (const a of Object.values(actors)) if (a && isRegistryName(a.name)) { const k = kingdomOf(w, a) + '|' + baseName(w, a); (groups.get(k) ?? groups.set(k, []).get(k)).push(a.id); }
  for (const [k, ids] of groups) {
    const base = k.slice(k.indexOf('|') + 1);
    ids.sort().forEach((id, i) => names.set(id, i === 0 ? base : base + ' ' + (BYNAMES[i - 1] ?? 'the ' + (i + 1) + 'th of the name')));
  }
  indexes.set(actors, {names});
  return names;
}

// The name to show for a person. Anyone with a real name keeps it.
export function displayName(w, a) {
  if (!a) return null;
  if (!isRegistryName(a.name)) return a.name;
  return nameIndex(w, a.id).get(a.id) ?? baseName(w, a);
}

const CALLING = {artisan: 'Smith and craftsworker', miner: 'Miner', merchant: 'Merchant', clergy: 'Priest', seer: 'Seer', scholar: 'Scholar', physician: 'Physician',
  soldier: 'Soldier', swordsman: 'Swordsman', household: 'Household servant', diplomat: 'Envoy', farmer: 'Farmer', sailor: 'Sailor', explorer: 'Groom and outrider',
  sorcerer: 'Scholar of the arcane', witch: 'Herbalist', spy: 'Labourer', assassin: 'Labourer', criminal: 'Labourer'}; // shadow trades keep their public cover
// What a person is known as here: their office or role first, then their work, else their rank.
export function occupationOf(w, a, {role, calling, professions = []} = {}) {
  if (role) return role;
  const c = calling ?? professions[0];
  if (c && CALLING[c]) return CALLING[c];
  if (c) return String(c).replaceAll('_', ' ').replace(/^./, x => x.toUpperCase());
  return (a?.rank ?? 0) >= 3 ? 'Of noble household' : (a?.age ?? 30) >= 60 ? 'Elder of the town' : 'Townsperson';
}

// Replace registry labels inside a sentence ("Westmark inhabitant 56's household") with the person's name.
// The label encodes the id: inhabitant n of the k-th founding realm is npc-k-(n-1); citizen i is expanded-i.
const REALMS = ['Yamamah', 'Ashford', 'Northreach', 'Valewood', 'Dunmere', 'Westmark'];
export function humanize(w, text) {
  if (typeof text !== 'string') return text;
  return text.replace(/\b([A-Z][a-z]+) (inhabitant|citizen) (\d+)\b/g, (m, realm, kind, n) => {
    const a = w.actors?.[kind === 'citizen' ? 'expanded-' + n : 'npc-' + REALMS.indexOf(realm) + '-' + (n - 1)];
    return a && a.name === m ? displayName(w, a) : m;
  });
}
