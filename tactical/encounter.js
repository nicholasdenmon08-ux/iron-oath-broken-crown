import {crownMustHold} from '../absence.js';
// Tactical field battle in the live world. The server creates the engagement from real strategic state (two
// hostile armies in the same kingdom, the same rules as strategy.js battle), places it on the real ground,
// holds both armies in escrow while it is fought, resolves each turn with a server-only seed and writes the
// outcome back: soldiers returned, fallen (dead and wounded through demography), prisoners in warLedger,
// named people wounded, captured or slain, equipment worn, damaged or taken, reputation, deeds and the
// chronicle. Battles never move the world clock: one is fought inside the current day (it costs one of the
// day's activity turns at the server route), and a battle left unfinished is settled by standing orders when
// the natural day turns.
import {companyOf, companyFought, companiesView, rejoin} from '../companies.js';
import {createBattle, deploy, aiDeployment, resolveTurn, aiOrders, tacticalView, report, setStanding, standingOrders, normalStanding, MAX_TURNS} from './engine.js';
import {commandMoraleBonus} from '../knowledge-influence.js';
import {appendItemEvent, recordBattleEquipment, notable, itemFame, addLegend, itemEpithet, combatRecord} from './heirlooms.js';
import {formationBattle} from '../formations.js';
import {takeRegion} from '../realm-wars.js';
import {detach, restore, normalizeArmy, pledgedLosses} from '../army.js';
import {warLedger} from '../warplus.js';
import {civilEnemies} from '../rebellion.js';
import {recordMilitaryResult} from '../military-command.js';
import {militaryDemographicLoss} from '../demography.js';
import {appearanceOf} from '../appearance.js';
import {WARDROBE} from '../apparel.js';
import {injure} from '../life.js';
import {hostileDeath} from '../absence.js';
import {draw} from '../variation.js';
import {depositRecord} from '../knowledge.js';
import {prisonerAction, ransomQuote} from './prisoners.js';
import {spendTurn} from '../integration.js';
import {presentView, presentResult} from './present.js';
import {displayName} from '../npc-identity.js';

// Significant outcomes go to the Grand Library through its public deposit API (idempotent keys, its own daily
// and total limits, its own privacy filters). A refused deposit never blocks the battle's settlement.
const plain = t => String(t ?? '').replace(/[^\p{L}\p{N}' ,.()-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 78) || 'Unnamed';
function archive(w, rec, entry) {
  try { const r = depositRecord(w, {...entry, subject: {...entry.subject, name: plain(entry.subject.name)}}); (rec.archive ??= []).push({key: entry.key, ...r}); return r; }
  catch (e) { (rec.archive ??= []).push({key: entry.key, refused: e.message}); return null; }
}

const need = (ok, msg) => { if (!ok) throw Error(msg); };
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const adult = a => a?.alive && a.age >= 18 && !a.provisionalAge;
const KIND_TO_TYPE = {levy: 'levy', spear: 'spearmen', sword: 'infantry', archer: 'archers', crossbow: 'crossbow', lightCavalry: 'lightCavalry', heavyCavalry: 'cavalry', guard: 'guard', engineer: 'engineer', mercenary: 'infantry'};
const KIND_NAME = {levy: 'levies', spear: 'spearmen', sword: 'swordsmen', archer: 'archers', crossbow: 'crossbowmen', lightCavalry: 'light horse', heavyCavalry: 'knights', guard: 'household guard', engineer: 'engineers', mercenary: 'sellswords'};
const TERRAIN = {mountains: 'mountains', river: 'river', forest: 'forest', coast: 'coast', farmland: 'farmland', plains: 'plains', forests: 'forest', marsh: 'river', mountain: 'mountains'};
const ARMOUR_SLOTS = ['head', 'torso', 'shoulders', 'arms', 'hands', 'legs', 'off'];
export const RANKS = [[20, 'legendary'], [10, 'heroic'], [5, 'renowned'], [2, 'distinguished'], [0, 'unproven']];
export const rankOf = deeds => RANKS.find(([n]) => deeds >= n)[1];

export function tacticalState(w) { return w.tactical ??= {battles: {}, active: {}, history: [], serial: 0}; }
export const inTacticalBattle = (w, id) => Boolean(w.tactical?.active?.[id]);
const key = (a, b) => [a, b].sort().join(':');
const placeOf = (w, id) => { const a = w.actors[id], loc = w.exploration?.locations?.[id]; return w.geography?.places?.[loc]?.region === a.regionId ? loc : null; };
const playerActors = w => new Set(Object.values(w.accounts ?? {}).map(x => x.actorId).filter(Boolean));

// Why these two may not meet in the field, or null. Same rules as strategy.js battle(), plus escrow locks.
export function engageBlock(w, attacker, defender) {
  const a = w.actors[attacker], b = w.actors[defender];
  if (!adult(a)) return 'Only an adult commander can give battle';
  if (!adult(b) || a.id === b.id) return 'No such enemy commander';
  if (w.warLedger?.captives?.[attacker] || w.warLedger?.captives?.[defender]) return 'A captive cannot give battle';
  if (inTacticalBattle(w, attacker) || inTacticalBattle(w, defender)) return 'Already in the field';
  if (a.regionId !== b.regionId) return b.name + ' is not in this kingdom';
  if (!(a.soldiers > 0)) return 'You have no soldiers under your own command';
  if (!(b.soldiers > 0)) return b.name + ' has no army';
  if (w.travel?.[a.id] || w.travel?.[b.id]) return 'An army on the march cannot be brought to battle';
  if ((w.battleCommand?.truces?.[key(attacker, defender)] ?? -1) >= w.day) return 'A binding ceasefire holds';
  if (crownMustHold(w, attacker, defender, w.fealty?.[defender]?.lord)) return 'Their ruler is away, and no crown may press an absent player';
  const civil = civilEnemies(w, attacker, defender);
  if (a.realm === b.realm && !civil) return 'Not an enemy';
  if (!civil) { const home = Object.values(w.regions).find(r => r.realm === a.realm), enemy = Object.values(w.regions).find(r => r.realm === b.realm); if (!home || !enemy || w.treaties?.[key(home.id, enemy.id)] !== 'war') return 'No declared war'; }
  return null;
}

function personSnapshot(w, id) {
  const a = w.actors[id], look = appearanceOf(w, id), gear = [];
  let protection = 0;
  for (const [slot, itemId] of Object.entries(a.equipment ?? {})) {
    const i = a.items?.[itemId], t = WARDROBE[i?.type]; if (!i || !t || (i.durability ?? 100) <= 0) continue;
    protection += t.protection ?? 0;
    gear.push({slot, id: i.id, type: i.type, name: i.name ?? t.name, fame: itemFame(i).tier, notable: notable(i), epithet: notable(i) ? itemEpithet(i) : null});
  }
  const m = a.military ?? {}, deeds = Math.max(0, Number.isFinite(m.heroicDeeds) ? m.heroicDeeds : 0), main = gear.find(g => g.slot === 'main'), mount = gear.find(g => g.slot === 'mount');
  return {id, name: a.name, look, heraldry: look?.heraldry ?? null, leadership: clamp(Number.isFinite(a.leadership) ? a.leadership : 50, 0, 100), heroicDeeds: deeds, heroicRank: rankOf(deeds),
    distinctions: (m.honors ?? []).filter(v => typeof v === 'string').slice(0, 6), mounted: !!mount, mount: mount?.name ?? null, armour: gear.filter(g => ARMOUR_SLOTS.includes(g.slot)).map(g => g.name),
    weapon: main?.id ?? null, weaponName: main?.name ?? null, protection: Math.min(20, protection), renownedItem: gear.some(g => g.notable), gear,
    record: {victories: m.victories ?? 0, defeats: m.defeats ?? 0, battles: (m.battles ?? []).length, rank: rankOf(deeds), commission: m.commission ?? null}};
}
// What the soldiers of one lord look like in the field: the lord's own colours, and how well they are kitted
// (household troops and knights best, levies worst; a wealthy lord's men better than a poor one's). Kit is drawn,
// never bought into combat power: TYPES already prices the troop kind.
const KIT = {guard: 'fine', heavyCavalry: 'fine', sword: 'good', crossbow: 'good', spear: 'standard', archer: 'standard', lightCavalry: 'standard', engineer: 'standard', mercenary: 'motley', levy: 'poor'};
function kitOf(w, owner, kind) {
  const a = w.actors[owner], look = appearanceOf(w, owner), h = look?.heraldry ?? null;
  return {tier: KIT[kind] ?? 'standard', colours: h?.colours ?? null, division: h?.division ?? null, charge: h?.charge ?? null, owner: a?.name ?? null, veteran: (a?.military?.experience ?? 0) >= 40};
}
// Standing orders the actor has set for their formations (used whenever no order is given, by the defender and
// by any battle fought headless). Defaults: auto posture, never withdraw early, pursue.
export const standingDefaults = a => normalStanding(a?.military?.standingOrders);
// Provisions with the army: one food feeds ten soldiers for the day of battle.
const supplyOf = a => clamp(Math.round(100 * Math.max(0, a?.food ?? 0) / Math.max(1, Math.ceil((a?.soldiers ?? 0) / 10))), 0, 100);

// Allies close enough to march to the sound of battle: sworn officers, vassals or the liege of the commander,
// in the same kingdom with their own soldiers, not marching, captive or already fighting. At most two.
function reinforcementsFor(w, commander, enemy, place) {
  const s = w.battleCommand?.officers ?? {}, c = w.actors[commander];
  return Object.values(w.actors).filter(x => x.id !== commander && x.id !== enemy && adult(x) && x.regionId === c.regionId && x.soldiers > 0 && !w.travel?.[x.id] && !w.warLedger?.captives?.[x.id] && !inTacticalBattle(w, x.id) &&
    (w.fealty?.[x.id]?.lord === commander || w.fealty?.[commander]?.lord === x.id || (s[x.id]?.lord === commander && s[x.id].status === 'active')) && !engageBlockAlly(w, x.id, enemy))
    .sort((a, b) => b.soldiers - a.soldiers || a.id.localeCompare(b.id)).slice(0, 2)
    .map(x => ({id: x.id, arrives: placeOf(w, x.id) && placeOf(w, x.id) === place ? 2 : 4}));
}
const engageBlockAlly = (w, ally, enemy) => { const a = w.actors[ally], b = w.actors[enemy]; return a.realm === b.realm && !civilEnemies(w, ally, enemy); };

function officersFor(w, commander) {
  const c = w.actors[commander];
  return Object.values(w.battleCommand?.officers ?? {}).filter(o => o.lord === commander && o.status === 'active').map(o => w.actors[o.officer])
    .filter(o => adult(o) && o.regionId === c.regionId && !w.travel?.[o.id] && !w.warLedger?.captives?.[o.id] && !inTacticalBattle(w, o.id)).sort((a, b) => a.id.localeCompare(b.id)).slice(0, 4);
}

// Formations from an army's real troop kinds (one per kind), owned by the actor who brought them.
// An arriving ally marches as one column (its largest kind gives the formation type; the mix is kept).
function formationsOf(w, owner, army, {commander = null, arrives = null, prefix, single = false}) {
  const a = w.actors[owner], kinds = Object.entries(army).filter(([, n]) => n > 0).sort(([x], [y]) => x.localeCompare(y));
  if (single && kinds.length) { const [kind] = [...kinds].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))[0], count = kinds.reduce((n, [, v]) => n + v, 0);
    return [{id: prefix + ':' + owner + ':column', name: (a.name ?? owner).split(' ')[0] + "'s column", type: KIND_TO_TYPE[kind] ?? 'levy', sourceType: kind, owner, count, mixed: Object.fromEntries(kinds),
      morale: clamp(Number.isFinite(a.morale) ? a.morale : 70, 10, 100), experience: clamp(a.military?.experience ?? 0, 0, 100), arrives, commander, kit: kitOf(w, owner, kind), standing: standingDefaults(a), company: companyOf(a, kind, army[kind])}]; }
  return kinds.map(([kind, count]) => ({id: prefix + ':' + owner + ':' + kind, name: (a.name ?? owner).split(' ')[0] + "'s " + (KIND_NAME[kind] ?? kind), type: KIND_TO_TYPE[kind] ?? 'levy', sourceType: kind, owner, count,
    morale: clamp(Number.isFinite(a.morale) ? a.morale : 70, 10, 100), experience: clamp(a.military?.experience ?? 0, 0, 100), arrives, commander, kit: kitOf(w, owner, kind), standing: standingDefaults(a), company: companyOf(a, kind, count)}));
}
// The commander rides with the guard, else the horse if mounted, else the largest foot formation.
function attachCommander(groups, snap) {
  const pick = groups.find(g => g.sourceType === 'guard') ?? (snap.mounted ? groups.find(g => ['heavyCavalry', 'lightCavalry'].includes(g.sourceType)) : null) ?? [...groups].sort((a, b) => b.count - a.count)[0];
  pick.commander = snap;
}

function battlePlace(w, attacker, defender, secret, id) {
  const a = w.actors[attacker], places = w.geography?.places ?? {};
  const here = placeOf(w, attacker) ?? placeOf(w, defender);
  if (here && places[here] && places[here].type !== 'kingdom') return places[here];
  const fields = Object.values(places).filter(p => p.region === a.regionId && ['county', 'province'].includes(p.type)).sort((x, y) => x.id.localeCompare(y.id));
  return fields.length ? fields[Math.floor(draw(secret, 'tactical-field', id) * fields.length)] : places[a.regionId] ?? null;
}
const weatherOf = r => { const c = r?.weather?.condition ?? 'clear'; return /snow|blizzard/.test(c) ? 'snow' : /fog|mist/.test(c) ? 'fog' : /rain|storm|shower/.test(c) ? 'rain' : 'clear'; };

// Begin a field battle: escrow both armies (and arriving allies), build the field and the AI's deployment.
export function engage(w, attacker, defender, secret, {headless = false} = {}) {
  need(typeof secret === 'string' && secret.length >= 8, 'server secret required');
  const why = engageBlock(w, attacker, defender); need(!why, why);
  const t = tacticalState(w), id = 'tb-' + w.day + '-' + (++t.serial), region = w.regions[w.actors[attacker].regionId];
  const place = battlePlace(w, attacker, defender, secret, id);
  const seed = [0, 1, 2].map(i => Math.floor(draw(secret, 'tactical-seed', id, i) * 2 ** 32).toString(36)).join('');
  const escrow = {}, before = {}, sides = [[], []], people = {};
  const take = (owner, side, opts) => { const a = w.actors[owner]; before[owner] = {...normalizeArmy(a)}; const army = detach(a, a.soldiers); escrow[owner] = {side, army}; return formationsOf(w, owner, army, {...opts, prefix: id}); };
  [[attacker, defender, 0], [defender, attacker, 1]].forEach(([cid, enemy, side]) => {
    const snap = personSnapshot(w, cid), allies = reinforcementsFor(w, cid, enemy, place?.id), officers = officersFor(w, cid).filter(o => !allies.some(x => x.id === o.id));
    const groups = take(cid, side, {}); attachCommander(groups, snap); for (const g of groups) if (g.commander) g.morale = clamp(g.morale + commandMoraleBonus(w, cid), 10, 100); /* the library: military science (cap +3) */ people[cid] = {side, role: 'commander'};
    groups.filter(g => !g.commander).forEach((g, i) => { const o = officers[i]; if (o) { g.officer = personSnapshot(w, o.id); people[o.id] = {side, role: 'officer'}; } });
    for (const ally of allies) { sides[side].push(...take(ally.id, side, {arrives: ally.arrives, single: true})); people[ally.id] = {side, role: 'ally'}; }
    sides[side].unshift(...groups);
  });
  const supply = [supplyOf({food: w.actors[attacker].food, soldiers: before[attacker] ? Object.values(before[attacker]).reduce((n, v) => n + v, 0) : 0}), supplyOf({food: w.actors[defender].food, soldiers: before[defender] ? Object.values(before[defender]).reduce((n, v) => n + v, 0) : 0})];
  let state = createBattle({seed, terrainKind: TERRAIN[place?.terrain] ?? TERRAIN[region?.terrain] ?? 'plains', weather: weatherOf(region), battleId: id, place: place ? {id: place.id, name: place.name, type: place.type} : null, sides, supply});
  state = deploy(state, 1, aiDeployment(state, 1));
  if (headless) state = deploy(state, 0, aiDeployment(state, 0));
  const rec = t.battles[id] = {id, day: w.day, attacker, defender, region: region?.id ?? null, place: place?.id ?? null, escrow, before, people, control: {0: headless ? 'standing-orders' : attacker, 1: 'standing-orders'}, state, settled: false, headless: headless || undefined};
  for (const p of Object.keys(people)) t.active[p] = id;
  return rec;
}

// Storming the walls of a kingdom the actor is besieging (layers.js startSiege): the hostile garrisons of that
// kingdom stand on the tactical wall. The gate is as battered as the siege has made it; the garrison is as fed as
// the kingdom's food and the length of the siege allow; ladders need engineers or siege equipment.
const sumOf = x => Object.values(x ?? {}).reduce((n, v) => n + v, 0);
export function stormBlock(w, attacker) {
  const a = w.actors[attacker]; if (!adult(a)) return 'Only an adult commander can storm walls';
  const sg = w.sieges?.[a.regionId]; if (!sg || sg.id !== attacker) return 'You are not besieging this kingdom';
  if (w.warLedger?.captives?.[attacker]) return 'A captive cannot give battle';
  if (inTacticalBattle(w, attacker) || w.tactical?.active?.['siege:' + a.regionId]) return 'Already in the field';
  if (w.travel?.[attacker]) return 'An army on the march cannot storm walls';
  if (crownMustHold(w, attacker, w.regions[a.regionId]?.occupation?.sovereign ?? w.regions[a.regionId]?.owner)) return 'Their ruler is away, and no crown may press an absent player';
  if (!(a.soldiers >= 20)) return 'An assault needs at least twenty soldiers';
  if (!hostileGarrisons(w, attacker).length) return 'No garrison holds the walls: the siege itself will take the town';
  return null;
}
function hostileGarrisons(w, attacker) {
  const a = w.actors[attacker];
  return Object.entries(w.warLedger?.garrisons ?? {}).filter(([pid, g]) => w.geography?.places?.[pid]?.region === a.regionId && g.owner !== attacker && (w.actors[g.owner]?.realm !== a.realm || civilEnemies(w, attacker, g.owner)) && sumOf(g.units) > 0)
    .sort(([x], [y]) => x.localeCompare(y)).slice(0, 6);
}
export function storm(w, attacker, secret, {headless = false} = {}) {
  need(typeof secret === 'string' && secret.length >= 8, 'server secret required');
  const why = stormBlock(w, attacker); need(!why, why);
  const t = tacticalState(w), id = 'tb-' + w.day + '-' + (++t.serial), a = w.actors[attacker], region = w.regions[a.regionId], sg = w.sieges[a.regionId], l = warLedger(w);
  const garrisons = hostileGarrisons(w, attacker), fort = Math.max(1, region.fortification ?? 50), worn = clamp((sg.progress ?? 0) / fort, 0, 1);
  const seed = [0, 1, 2].map(i => Math.floor(draw(secret, 'tactical-seed', id, i) * 2 ** 32).toString(36)).join('');
  const escrow = {}, before = {}, people = {}, sides = [[], []];
  before[attacker] = {...normalizeArmy(a)}; const army = detach(a, a.soldiers); escrow[attacker] = {side: 0, army};
  const groups = formationsOf(w, attacker, army, {prefix: id}); attachCommander(groups, personSnapshot(w, attacker)); people[attacker] = {side: 0, role: 'commander'};
  for (const g of groups) if (g.commander) g.morale = clamp(g.morale + commandMoraleBonus(w, attacker), 10, 100);
  const officers = officersFor(w, attacker); groups.filter(g => !g.commander).forEach((g, i) => { const o = officers[i]; if (o) { g.officer = personSnapshot(w, o.id); people[o.id] = {side: 0, role: 'officer'}; } });
  sides[0].push(...groups);
  // The garrison: each post's men by kind (one mixed column per post if there are too many), under the lord who
  // keeps the largest garrison if that lord is present and free to fight.
  const parts = garrisons.flatMap(([pid, g]) => Object.entries(g.units).filter(([, n]) => n > 0).map(([kind, n]) => ({pid, g, kind, n})));
  const merge = parts.length > 10;
  for (const [pid, g] of garrisons) {
    const key = 'garrison:' + pid, units = Object.fromEntries(Object.entries(g.units).filter(([, n]) => n > 0)); escrow[key] = {side: 1, army: units, garrison: pid, owner: g.owner}; g.units = {};
    const lord = w.actors[g.owner], kinds = Object.entries(units).sort(([x], [y]) => x.localeCompare(y)), place = w.geography.places[pid]?.name ?? 'the walls';
    const base = {owner: key, morale: clamp(Number.isFinite(lord?.morale) ? lord.morale : 70, 10, 100), experience: clamp(lord?.military?.experience ?? 0, 0, 100), standing: standingDefaults(lord)};
    if (merge) { const [kind] = [...kinds].sort((x, y) => y[1] - x[1])[0]; sides[1].push({...base, id: id + ':' + key + ':column', name: 'Garrison of ' + place, type: KIND_TO_TYPE[kind] ?? 'levy', sourceType: kind, count: sumOf(units), mixed: units, kit: kitOf(w, g.owner, kind)}); }
    else for (const [kind, n] of kinds) sides[1].push({...base, id: id + ':' + key + ':' + kind, name: place + ' ' + (KIND_NAME[kind] ?? kind), type: KIND_TO_TYPE[kind] ?? 'levy', sourceType: kind, count: n, kit: kitOf(w, g.owner, kind)});
  }
  const [mainPost] = [...garrisons].sort(([p1], [p2]) => sumOf(escrow['garrison:' + p2].army) - sumOf(escrow['garrison:' + p1].army) || p1.localeCompare(p2))[0];
  const main = escrow['garrison:' + mainPost].owner, keeper = w.actors[main];
  const castellan = adult(keeper) && keeper.regionId === a.regionId && !w.travel?.[main] && !inTacticalBattle(w, main) && !w.warLedger?.captives?.[main] ? main : null;
  if (castellan) { const snap = personSnapshot(w, castellan), pick = [...sides[1]].sort((x, y) => y.count - x.count)[0]; pick.commander = snap; people[castellan] = {side: 1, role: 'commander'}; }
  const food = clamp(Math.round(100 * (region.foodSupply ?? 0) / Math.max(1, region.foodDemand ?? 1)), 0, 100);
  const supply = [supplyOf({food: a.food, soldiers: sumOf(army)}), clamp(food - (sg.tactic === 'blockade' ? 25 : 0) - Math.round(30 * worn), 0, 100)];
  const siege = {gateHp: clamp(Math.round(100 - 85 * worn), 15, 100), ladders: (army.engineer ?? 0) > 0 || (l.equipment?.[attacker] ?? 0) > 0};
  const placeRec = w.geography?.places?.[mainPost] ?? w.geography?.places?.[region.id] ?? null;
  let state = createBattle({seed, siege, supply, weather: weatherOf(region), battleId: id, place: placeRec ? {id: placeRec.id, name: placeRec.name, type: placeRec.type} : {id: region.id, name: region.name, type: 'kingdom'}, sides});
  state = deploy(state, 1, aiDeployment(state, 1)); if (headless) state = deploy(state, 0, aiDeployment(state, 0));
  const rec = t.battles[id] = {id, kind: 'siege', day: w.day, attacker, defender: castellan ?? main, region: region.id, place: placeRec?.id ?? null, escrow, before, people, control: {0: headless ? 'standing-orders' : attacker, 1: 'standing-orders'}, state, settled: false,
    siege: {region: region.id, gateStart: siege.gateHp, progress: sg.progress ?? 0, fortification: fort}, headless: headless || undefined};
  for (const p of Object.keys(people)) t.active[p] = id; t.active['siege:' + region.id] = id;
  return rec;
}
// The walls carried: the kingdom passes exactly as when siegeTick completes a siege. Repulsed: the siege goes on,
// and a gate broken in the attempt counts toward it.
function settleSiege(w, rec, s) {
  const t = tacticalState(w); if (t.active['siege:' + rec.siege.region] === rec.id) delete t.active['siege:' + rec.siege.region];
  const r = w.regions[rec.siege.region], a = w.actors[rec.attacker], sg = w.sieges?.[rec.siege.region];
  if (s.winner === 0 && a?.alive && r) {
    takeRegion(w, r, a.id); if (sg?.id === a.id) delete w.sieges[rec.siege.region];
    (w.notices ??= []).push({actor: a.id, day: w.day, text: 'Your forces stormed the walls and took ' + r.name + '.'});
    return 'carried';
  }
  if (sg && sg.id === rec.attacker) { sg.assaults = (sg.assaults ?? 0) + 1; if (s.siege?.breached) sg.progress = (sg.progress ?? 0) + 5; }
  return s.winner === 1 ? 'repulsed' : 'broken off';
}
// NPC armies fight through the same tactical rules, headless and bounded (24 turns at most), then settle.
export function fieldBattleHeadless(w, attacker, defender, secret) { const rec = engage(w, attacker, defender, secret, {headless: true}); autoResolve(w, rec, secret); return rec.result; }
export function stormHeadless(w, attacker, secret) { const rec = storm(w, attacker, secret, {headless: true}); autoResolve(w, rec, secret); return rec.result; }

const recordFor = (w, id) => { const t = tacticalState(w), b = t.active[id]; return b ? t.battles[b] : null; };
// Player actions inside their battle. The defender (or any player defender) fights with server standing orders.
export function tacticalAction(w, id, body, secret) {
  if (body?.action === 'engage') return engage(w, id, body.defender, secret).id;
  if (body?.action === 'release') return releasePrisoners(w, id, body.prisoners);
  // Storming the walls costs one of the day's activities, like giving battle (the server rolls back on refusal).
  if (body?.action === 'storm') { const why = stormBlock(w, id); need(!why, why); spendTurn(w, id, '/tactical/storm'); return storm(w, id, secret).id; }
  if (['ransom-offer', 'ransom-accept', 'exchange-offer', 'exchange-accept'].includes(body?.action)) return prisonerAction(w, id, body);
  if (body?.action === 'standing-defaults') { const a = w.actors[id]; need(adult(a), 'Only an adult commander sets standing orders'); const m = a.military ??= {experience: 0, victories: 0, defeats: 0, doctrine: 'balanced'}; return m.standingOrders = normalStanding(body.standing ?? body); }
  const rec = recordFor(w, id); need(rec && !rec.settled, 'You are not in a field battle');
  need(rec.control[0] === id, 'Only the commander who gave battle issues its orders');
  if (body?.action === 'deploy') { rec.state = deploy(rec.state, 0, Array.isArray(body.placements) ? body.placements : []); return rec.state.status; }
  // Standing orders for one formation: its officer follows them whenever it is given no order. No turn passes.
  if (body?.action === 'standing') { rec.state = setStanding(rec.state, 0, body.unit, {posture: body.posture, withdrawAt: body.withdrawAt, pursue: body.pursue}); return rec.state.units.find(u => u.id === body.unit).standing; }
  if (['orders', 'retreat', 'surrender'].includes(body?.action)) {
    const given = body.action === 'orders' ? (Array.isArray(body.orders) ? body.orders : []) : [{kind: body.action}];
    const orders = rec.state.status === 'active' && body.action === 'orders' ? [...given, ...standingOrders(rec.state, 0, given)] : given;
    need(rec.state.status === 'active', rec.state.status === 'deployment' ? 'Deploy your formations first' : 'The battle is over');
    need(body.turn === undefined || body.turn === rec.state.turn, 'stale turn');
    rec.state = resolveTurn(rec.state, rec.state.turn, orders, aiOrders(rec.state, 1));
    if (rec.state.status === 'resolved') settle(w, rec, secret);
    return rec.state.status;
  }
  throw Error('Unknown battle order');
}

// Standing orders finish a battle (used at the turn of the natural day, never to advance it).
export function autoResolve(w, rec, secret) {
  let s = rec.state;
  if (s.status === 'deployment') { if (!s.deployed[0]) s = deploy(s, 0, aiDeployment(s, 0)); if (!s.deployed[1]) s = deploy(s, 1, aiDeployment(s, 1)); }
  while (s.status === 'active') s = resolveTurn(s, s.turn, aiOrders(s, 0), aiOrders(s, 1));
  rec.state = s; settle(w, rec, secret);
}

// Only generated common folk may die in battle: never players, rulers, or any authored or canonical character.
const killable = (w, id) => { const a = w.actors[id]; return a?.kind === 'npc' && /^npc-\d+-\d+$/.test(id) && !playerActors(w).has(id) && !Object.values(w.regions).some(r => r.owner === id) && !a.canonical && !a.canonKey; };
function takeItem(w, fromId, toId, itemId, rec, why) {
  const a = w.actors[fromId], b = w.actors[toId], item = a?.items?.[itemId]; if (!item || !b?.alive) return null;
  delete a.items[itemId]; for (const k of Object.keys(a.equipment ?? {})) if (a.equipment[k] === itemId) delete a.equipment[k];
  b.items ??= {}; b.items[itemId] = item;
  // Taken back by someone who once owned it is a recovery, not a capture.
  const back = (item.history ?? []).some(e => e.owner === toId && e.event !== 'captured');
  appendItemEvent(item, {id: rec.id + ':' + (back ? 'recovered' : 'captured') + ':' + itemId, itemId, event: back ? 'recovered' : 'captured', day: w.day, owner: toId, from: fromId, battleId: rec.id, how: why});
  archive(w, rec, {key: 'heirloom:' + itemId + ':' + rec.id + ':' + (back ? 'recovered' : 'captured'), kind: 'heirloom', subject: {type: 'item', id: itemId, name: item.name ?? WARDROBE[item.type]?.name ?? item.type}, verified: true, source: 'witnessed', region: rec.region, actors: [fromId, toId],
    facts: {event: back ? 'recovered' : 'captured', battle: rec.id, fame: itemFame(item).tier}});
  return item;
}
function deed(w, id, rec, text, k) {
  const a = w.actors[id]; if (!a?.alive) return false;
  const m = a.military ??= {experience: 0, victories: 0, defeats: 0, doctrine: 'balanced'}; m.deeds ??= [];
  const dk = rec.id + ':' + k; if (m.deeds.some(d => d.key === dk)) return false;
  m.deeds.push({key: dk, battleId: rec.id, day: w.day, deed: text}); if (m.deeds.length > 60) m.deeds.splice(0, m.deeds.length - 60);
  m.heroicDeeds = (m.heroicDeeds ?? 0) + 1;
  archive(w, rec, {key: 'deed:' + dk, kind: 'deed', subject: {type: 'person', id, name: a.name}, verified: true, source: 'witnessed', region: rec.region, actors: [id], facts: {battle: rec.id, deed: plain(text).slice(0, 58), deeds: m.heroicDeeds}});
  const rank = rankOf(m.heroicDeeds), title = {distinguished: 'Distinguished in the field', renowned: 'Renowned captain', heroic: 'Hero of the realm', legendary: 'Legend of the Broken Crown'}[rank];
  m.honors ??= []; if (title && !m.honors.includes(title)) m.honors.push(title);
  return true;
}

// Write the resolved battle into the world. Idempotent: a settled record is never applied twice.
export function settle(w, rec, secret) {
  need(rec.state.status === 'resolved', 'battle not resolved');
  if (rec.settled) return rec.result;
  const s = rec.state, l = warLedger(w), sideOf = side => side === 0 ? rec.attacker : rec.defender;
  const winnerId = s.winner === null ? null : sideOf(s.winner), loserId = s.winner === null ? null : sideOf(1 - s.winner);
  const owners = {};
  for (const u of s.units) {
    const o = owners[u.owner] ??= {survivors: {}, fallen: {}, captured: {}, initial: 0};
    const mix = u.mixed ?? {[u.sourceType]: u.initial}, total = Object.values(mix).reduce((n, v) => n + v, 0);
    // A merged formation's outcome is shared out by its kinds in proportion (largest remainder; exact totals).
    const split = (n, into) => { let left = n; const parts = Object.entries(mix).map(([k, v]) => ({k, exact: total ? n * v / total : 0})); for (const p of parts) { const f = Math.floor(p.exact); into[p.k] = (into[p.k] ?? 0) + f; left -= f; } parts.sort((a, b) => (b.exact % 1) - (a.exact % 1) || a.k.localeCompare(b.k)); for (const p of parts) if (left > 0) { into[p.k]++; left--; } };
    split(u.count, o.survivors); split(u.fallen, o.fallen); split(u.captured, o.captured); o.initial += u.initial;
  }
  const people = [], sum = x => Object.values(x).reduce((n, v) => n + v, 0);
  for (const [owner, o] of Object.entries(owners)) {
    const a = w.actors[owner], fallen = sum(o.fallen), captured = sum(o.captured), survivors = sum(o.survivors), esc = rec.escrow[owner];
    need(o.initial === survivors + fallen + captured && o.initial === sum(esc.army), 'tactical conservation failed');
    // A garrison's men go back to its post (the fallen are lost as siegeTick counts them, without demography).
    if (esc.garrison) {
      const g = (l.garrisons ??= {})[esc.garrison] ??= {owner: esc.owner, units: {}}, keep = o2 => Object.fromEntries(Object.entries(o2).filter(([, n]) => n > 0));
      for (const [k, n] of Object.entries(o.survivors)) if (n > 0) g.units[k] = (g.units[k] ?? 0) + n;
      const captor = s.winner === null ? null : sideOf(1 - esc.side);
      if (captured && captor) (l.prisoners ??= {})[rec.id + ':' + owner] = {battle: rec.id, captor, from: esc.owner, units: keep(o.captured), day: w.day};
      else if (captured) for (const [k, n] of Object.entries(o.captured)) if (n > 0) g.units[k] = (g.units[k] ?? 0) + n;
      people.push({id: esc.owner, garrison: esc.garrison, name: (w.actors[esc.owner]?.name ?? 'The garrison') + ' (garrison)', side: esc.side, initial: o.initial, survivors: survivors + (captor ? 0 : captured), dead: fallen ? Math.ceil(fallen * .4) : 0, wounded: fallen - (fallen ? Math.ceil(fallen * .4) : 0), captured: captor ? captured : 0});
      continue;
    }
    restore(a, Object.fromEntries(Object.entries(o.survivors).filter(([, n]) => n > 0)));
    const lost = {}; for (const k of new Set([...Object.keys(o.fallen), ...Object.keys(o.captured)])) lost[k] = (o.fallen[k] ?? 0) + (o.captured[k] ?? 0);
    pledgedLosses(w, owner, rec.before[owner], lost);
    if (fallen) militaryDemographicLoss(w, a, fallen);
    const captor = s.winner === null ? null : sideOf(1 - rec.escrow[owner].side);
    if (captured && captor) l.prisoners ??= {}, l.prisoners[rec.id + ':' + owner] = {battle: rec.id, captor, from: owner, units: Object.fromEntries(Object.entries(o.captured).filter(([, n]) => n > 0)), day: w.day};
    else if (captured) restore(a, Object.fromEntries(Object.entries(o.captured).filter(([, n]) => n > 0))); // no victor to hold them: they find their way back
    people.push({id: owner, name: a.name, side: rec.escrow[owner].side, initial: o.initial, survivors: survivors + (captor ? 0 : captured), dead: fallen ? Math.ceil(fallen * .4) : 0, wounded: fallen - (fallen ? Math.ceil(fallen * .4) : 0), captured: captor ? captured : 0});
  }
  const rand = (...p) => draw(secret, 'tactical-fate', rec.id, ...p);
  // Equipment carried into the field: participation in its chronicle, and wear or damage from the fighting.
  for (const {person, u} of s.units.flatMap(u => [u.commander && {person: u.commander, u}, u.officer && {person: u.officer, u}].filter(Boolean))) {
    const a = w.actors[person.id]; if (!a) continue;
    const outcome = s.winner === null ? 'undecided' : s.winner === u.side ? 'victory' : 'defeat';
    for (const g of person.gear ?? []) {
      const item = a.items?.[g.id]; if (!item) continue;
      recordBattleEquipment(item, rec, person.id, {day: w.day, outcome, place: rec.place});
      if (g.slot === 'mount') continue;
      const hit = Math.floor(rand('wear', person.id, g.id) * (u.fallen > u.initial * .3 ? 18 : 8));
      if (hit > 0) { item.durability = Math.max(0, (item.durability ?? 100) - hit); appendItemEvent(item, {id: rec.id + ':damage:' + person.id + ':' + g.id, itemId: item.id, event: item.durability === 0 ? 'broken' : 'battle-damage', battleId: rec.id, wielder: person.id, day: w.day, amount: hit}); }
    }
  }
  // Named people: personal combat first (the only source of personal kills), then the fate of each leader's formation.
  const fates = [], seen = new Set();
  const named = s.units.flatMap(u => [u.commander && {person: u.commander, u, role: 'commander'}, u.officer && {person: u.officer, u, role: 'officer'}].filter(Boolean));
  const findPerson = pid => named.find(n => n.person.id === pid);
  for (const turn of s.log) for (const act of turn.actions ?? []) {
    if (act.kind === 'heroic-rally') deed(w, act.commander, rec, 'Rallied a broken formation on turn ' + turn.turn, 'rally:' + turn.turn);
    if (act.kind === 'victory-against-odds') deed(w, act.commander, rec, 'Won the field against odds of ' + Math.round(100 / Math.max(.01, act.ratio)) / 100 + ' to one', 'odds');
    if (act.kind !== 'personal-combat' || seen.has(act.loser)) continue;
    const victim = w.actors[act.loser], victor = w.actors[act.winner]; if (!victim?.alive) continue;
    seen.add(act.loser);
    // Every killing blow passes the Right of Absence guard (absence.js), which spares protected characters.
    const lethal = act.severity >= 75 && killable(w, act.loser) && rand('duel-death', act.loser) < .5;
    const dies = lethal && hostileDeath(w, act.loser, {cause: 'personal-combat', by: act.winner, battle: rec.id, fallback: 'injury', severity: act.severity}).outcome === 'died';
    if (dies) fates.push({id: act.loser, name: victim.name, fate: 'slain', by: act.winner});
    else if (lethal) fates.push({id: act.loser, name: victim.name, fate: 'wounded', severity: Math.min(90, act.severity), by: act.winner}); // spared by the guard, already wounded
    else { injure(w, act.loser, 'battle', clamp(act.severity, 1, 90)); fates.push({id: act.loser, name: victim.name, fate: 'wounded', severity: act.severity, by: act.winner}); }
    deed(w, act.winner, rec, (dies ? 'Slew ' : 'Bested ') + victim.name + ' in single combat', 'duel:' + act.loser);
    const weapon = act.weapon && victor?.items?.[act.weapon];
    if (weapon) appendItemEvent(weapon, {id: rec.id + ':' + (dies ? 'kill' : 'defeat') + ':' + act.loser, itemId: weapon.id, event: dies ? 'personal-kill' : 'heroic-deed', source: 'personal-combat', battleId: rec.id, wielder: act.winner, opponent: act.loser, opponentName: victim.name, day: w.day, deed: dies ? undefined : 'Bested ' + victim.name + ' in single combat'});
  }
  for (const {person, u, role} of named) {
    const a = w.actors[person.id]; if (!a?.alive || seen.has(person.id)) continue;
    const enemy = sideOf(1 - u.side), taken = u.count === 0 && u.captured > 0 && s.winner !== null && s.winner !== u.side;
    if (taken && !l.captives[person.id] && adult(a) && w.actors[enemy]?.alive) {
      l.captives[person.id] = {captor: enemy, units: {}, ransom: 20, day: w.day, battle: rec.id};
      fates.push({id: person.id, name: a.name, fate: 'captured', by: enemy});
      if (person.weapon) { const item = takeItem(w, person.id, enemy, person.weapon, rec, 'taken from a captive'); if (item) fates.at(-1).item = item.name ?? WARDROBE[item.type]?.name ?? item.type; }
      continue;
    }
    if (role === 'officer' && u.count === 0 && u.fallen > 0 && killable(w, person.id) && rand('fell', person.id) < .3) {
      const fate = hostileDeath(w, person.id, {cause: 'battle', by: enemy, battle: rec.id, fallback: 'injury', severity: 50});
      fates.push(fate.outcome === 'died' ? {id: person.id, name: a.name, fate: 'fell with their formation'} : {id: person.id, name: a.name, fate: 'wounded', severity: 50});
      continue;
    }
    if (u.fallen >= u.initial * .5 && rand('hurt', person.id) < .6) { const sev = 10 + Math.floor(rand('sev', person.id) * 30); injure(w, person.id, 'battle', sev); fates.push({id: person.id, name: a.name, fate: 'wounded', severity: sev}); }
  }
  // What the soldiers say afterwards: a tale about the victor's notable blade, kept as unverified legend only.
  if (s.winner !== null) { const v = w.actors[winnerId], blade = v?.items?.[v?.equipment?.main];
    if (blade && notable(blade)) { const tales = ['that it never once broke in the hand that bore it', 'that it was quenched in a river at night by the first smith of the house', 'that the enemy line wavered at the sight of it', 'that it has drunk the blood of a hundred men'];
      archive(w, rec, {key: 'legend:' + rec.id + ':' + blade.id, kind: 'heirloom', subject: {type: 'item', id: blade.id, name: blade.name ?? WARDROBE[blade.type]?.name ?? 'blade'}, verified: false, source: 'legend', region: rec.region, actors: [winnerId], facts: {told: 'by soldiers after battle', battle: rec.id}});
      addLegend(blade, {id: rec.id + ':tale', claim: 'Soldiers of ' + v.name + ' say of ' + (blade.name ?? WARDROBE[blade.type]?.name ?? 'the blade') + ' ' + tales[Math.floor(rand('tale') * tales.length)] + '.', source: 'social-memory', day: w.day, teller: winnerId}); } }
  // Reputation and the commanders' records.
  const commanders = [rec.attacker, rec.defender];
  const initial = report(s).map(r => r.initial);
  if (s.winner !== null) {
    const win = w.actors[winnerId], lose = w.actors[loserId];
    const lossOf = id => (people.find(p => p.id === id)?.initial ?? 0) - (people.find(p => p.id === id)?.survivors ?? 0);
    if (win?.alive) { recordMilitaryResult(win, true, lossOf(winnerId)); win.morale = clamp((win.morale ?? 70) + 5, 0, 100); win.renown = (win.renown ?? 0) + Math.min(25, 2 + Math.round(initial[1 - s.winner] / 25)); }
    if (lose?.alive) { recordMilitaryResult(lose, false, lossOf(loserId)); lose.morale = clamp((lose.morale ?? 70) - (s.outcome === 'retreat' ? 5 : 10), 0, 100); lose.renown = Math.max(0, (lose.renown ?? 0) - (s.outcome === 'surrender' ? 4 : 2)); }
  }
  if (s.outcome === 'surrender' || s.outcome === 'stand-down') (w.battleCommand ??= {plans: {}, officers: {}, offers: {}}).truces ??= {}, w.battleCommand.truces[key(rec.attacker, rec.defender)] = w.day + 30;
  const side = r => ({initial: r.initial, survivors: r.survivors, fallen: r.fallen, captured: r.captured});
  const [ra, rd] = report(s);
  (w.strategyJournal ??= []).push({day: w.day, attacker: rec.attacker, defender: rec.defender, winner: winnerId, attackerLoss: ra.losses, defenderLoss: rd.losses, terrain: s.terrainKind, place: rec.place, tactical: rec.id, outcome: s.outcome});
  const placeName = w.geography?.places?.[rec.place]?.name ?? w.regions[rec.region]?.name ?? 'the field';
  const title = (rec.kind === 'siege' ? 'Assault on ' : 'Battle of ') + placeName;
  const summary = s.winner === null ? 'The hosts of ' + w.actors[rec.attacker]?.name + ' and ' + w.actors[rec.defender]?.name + ' parted with the field undecided (' + s.outcome + ').'
    : w.actors[winnerId]?.name + ' defeated ' + w.actors[loserId]?.name + (s.outcome === 'surrender' ? ', who surrendered' : s.outcome === 'retreat' ? ', who retreated' : '') + '.';
  const chron = w.chronicles ??= {known: {}, events: [], serial: 0};
  chron.events.push({id: ++chron.serial, day: w.day, type: 'battle', actor: winnerId ?? rec.attacker, name: title, related: [...new Set([...commanders, ...Object.keys(rec.people)])].filter(x => x !== (winnerId ?? rec.attacker)), battle: rec.id, place: rec.place, summary});
  const result = {id: rec.id, title, day: w.day, place: rec.place, placeName, region: rec.region, terrain: s.terrainKind, weather: s.weather, outcome: s.outcome, turns: s.turn - 1, attacker: rec.attacker, defender: rec.defender, winner: winnerId,
    summary, sides: [side(ra), side(rd)], people, fates};
  archive(w, rec, {key: 'battle:' + rec.id, kind: 'battle', subject: {type: 'battle', id: rec.id, name: title}, verified: true, source: 'witnessed', region: rec.region, actors: [...new Set([...commanders, ...Object.keys(rec.people)])],
    facts: {outcome: s.outcome, winnerSide: s.winner === null ? 'none' : s.winner === 0 ? 'attacker' : 'defender', attackerMen: ra.initial, defenderMen: rd.initial, attackerFallen: ra.fallen, defenderFallen: rd.fallen, taken: ra.captured + rd.captured, turns: s.turn - 1}});
  // A blade whose bearer lost a single combat remembers that too, as documented fact (no fame is gained by it).
  for (const turn of s.log) for (const act of turn.actions ?? []) {
    if (act.kind !== 'personal-combat') continue; const loser = w.actors[act.loser], blade = loser?.items?.[loser?.equipment?.main];
    if (blade) appendItemEvent(blade, {id: rec.id + ':lost-duel:' + act.loser, itemId: blade.id, event: 'personal-defeat', source: 'personal-combat', battleId: rec.id, wielder: act.loser, opponent: act.winner, opponentName: w.actors[act.winner]?.name ?? null, day: w.day});
  }
  // Persistent service records: every named person who fought keeps the battle in their own military record.
  for (const [pid, p] of Object.entries(rec.people)) {
    const a = w.actors[pid]; if (!a) continue; const m = a.military ??= {experience: 0, victories: 0, defeats: 0, doctrine: 'balanced'}; m.battles ??= [];
    if (m.battles.some(b => b.battleId === rec.id)) continue;
    m.battles.push({battleId: rec.id, day: w.day, title, role: p.role, side: p.side === 0 ? 'attacker' : 'defender', outcome: s.winner === null ? 'undecided' : s.winner === p.side ? 'victory' : 'defeat', fate: fates.find(f => f.id === pid)?.fate ?? null, kind: rec.kind ?? 'field'});
    if (m.battles.length > 40) m.battles.splice(0, m.battles.length - 40);
  }
  // Each arm that fought under a living commander remembers it together (companies.js). A garrison's men belong to its post.
  for (const [owner, o] of Object.entries(owners)) { const a = w.actors[owner], esc = rec.escrow[owner]; if (!a?.alive || esc.garrison) continue; const result = s.winner === null ? 'undecided' : s.winner === esc.side ? 'victory' : 'defeat';
    for (const kind of Object.keys(esc.army)) { const survivors = (o.survivors[kind] ?? 0) + (s.winner === null ? o.captured[kind] ?? 0 : 0); companyFought(w, a, kind, {battle: rec.id, title, placeName, initial: survivors + (o.fallen[kind] ?? 0) + (s.winner === null ? 0 : o.captured[kind] ?? 0), survivors, result}); } }
  // War animals that marched with either host share its fortune, as in the abstract battle.
  if (s.winner !== null) { formationBattle(w, rec.attacker, s.winner !== 0, secret + ':' + rec.id); if (w.actors[rec.defender]) formationBattle(w, rec.defender, s.winner !== 1, secret + ':' + rec.id); }
  if (rec.kind === 'siege') result.siege = settleSiege(w, rec, s);
  result.archive = (rec.archive ?? []).map(x => ({key: x.key, reliability: x.reliability ?? null, refused: x.refused ?? null}));
  const t = tacticalState(w); t.history.push(result); if (t.history.length > 200) t.history.splice(0, t.history.length - 200);
  for (const p of Object.keys(rec.people)) if (t.active[p] === rec.id) delete t.active[p];
  rec.settled = true; rec.result = result; rec.state.log = rec.state.log.slice(-40);
  return result;
}

// Captors may free the soldiers they hold; the men walk home to their own lord.
export function releasePrisoners(w, id, prisonerKey) {
  const l = warLedger(w), p = l.prisoners?.[prisonerKey]; need(p && p.captor === id, 'No such prisoners in your keeping');
  const owner = w.actors[p.from]; if (owner?.alive) rejoin(owner, p.units);
  delete l.prisoners[prisonerKey]; return {released: sum(p.units), to: p.from};
}
const sum = x => Object.values(x ?? {}).reduce((n, v) => n + v, 0);

// At the turn of the natural day: finish yesterday's unfinished battles with standing orders, and send home
// prisoners whose captor has died.
export function tacticalTick(w, secret = 'tactical-tick') {
  const t = w.tactical; if (!t) return;
  for (const rec of Object.values(t.battles)) if (!rec.settled && rec.day < w.day) autoResolve(w, rec, secret);
  for (const [k, p] of Object.entries(w.warLedger?.prisoners ?? {})) if (!w.actors[p.captor]?.alive) { const o = w.actors[p.from]; if (o?.alive) rejoin(o, p.units); delete w.warLedger.prisoners[k]; }
  // Keep the store small: settled battles older than a season are reduced to their result.
  for (const [id, rec] of Object.entries(t.battles)) if (rec.settled && rec.day < w.day - 90) delete t.battles[id];
}

// What the player sees: their battle (their side only, fog applied), who they could engage and why not,
// prisoners and recent battles they took part in.
export function tacticalOverview(w, id) {
  const a = w.actors[id], rec = recordFor(w, id), t = w.tactical ?? {history: []};
  const enemies = Object.values(w.actors).filter(b => b.id !== id && b.alive && b.age >= 18 && b.soldiers > 0 && b.regionId === a?.regionId && (b.realm !== a.realm || civilEnemies(w, id, b.id)))
    .sort((x, y) => x.id.localeCompare(y.id)).slice(0, 20).map(b => ({id: b.id, name: displayName(w, b), realm: b.realm, strength: b.soldiers >= 10 ? 'about ' + Math.round(b.soldiers / 10) * 10 : 'a few', why: engageBlock(w, id, b.id)}));
  const mine = rec ? (rec.control[0] === id ? 0 : rec.escrow[id]?.side ?? rec.people[id]?.side) : null;
  const history = t.history.filter(h => h.attacker === id || h.defender === id || h.people?.some(p => p.id === id)).slice(-5).reverse();
  const done = Object.values(t.battles ?? {}).filter(r => r.settled && r.day === w.day && (r.control[0] === id || r.people[id])).sort((x, y) => y.id.localeCompare(x.id, undefined, {numeric: true}))[0];
  // Names are shown as everyone else sees them (display text only; stored records keep their labels).
  const last = !rec && done ? {view: presentView(w, done.state, tacticalView(done.state, done.control[0] === id ? 0 : done.people[id].side)), result: presentResult(w, done.state, done.result)} : null;
  return {soldiers: a?.soldiers ?? 0, inBattle: !!rec, last, commanding: rec ? rec.control[0] === id : false, battle: rec ? presentView(w, rec.state, tacticalView(rec.state, mine ?? 0)) : null,
    enemies, prisoners: Object.entries(w.warLedger?.prisoners ?? {}).filter(([, p]) => p.captor === id || p.from === id).map(([k, p]) => ({key: k, captor: w.actors[p.captor]?.name, from: w.actors[p.from]?.name, count: sum(p.units), yours: p.captor === id, day: p.day, ransom: ransomQuote(p), offer: p.offer ? {price: p.offer.price} : null, exchangeFor: p.exchangeOffer?.for ?? null})),
    recent: history, record: a?.military ? {heroicDeeds: a.military.heroicDeeds ?? 0, rank: rankOf(a.military.heroicDeeds ?? 0), honors: a.military.honors ?? [], deeds: (a.military.deeds ?? []).slice(-5), battles: (a.military.battles ?? []).slice(-8).reverse()} : null,
    standing: standingDefaults(a), supply: a ? supplyOf(a) : 0, companies: companiesView(a),
    siege: siegeOffer(w, id)};
}

// The besieger's view of the walls before a storm: never the garrison's exact numbers, only what scouts can tell.
function siegeOffer(w, id) {
  const a = w.actors[id], sg = a && w.sieges?.[a.regionId]; if (!sg || sg.id !== id) return null;
  const r = w.regions[a.regionId], men = hostileGarrisons(w, id).reduce((n, [, g]) => n + sumOf(g.units), 0), worn = clamp((sg.progress ?? 0) / Math.max(1, r.fortification ?? 50), 0, 1);
  return {region: r.id, name: r.name, progress: sg.progress ?? 0, fortification: r.fortification ?? 50, tactic: sg.tactic, assaults: sg.assaults ?? 0,
    garrison: men >= 10 ? 'about ' + Math.round(men / 10) * 10 : men > 0 ? 'a few' : 'none', gate: worn >= .6 ? 'splintered' : worn >= .3 ? 'battered' : 'sound', ladders: (a.army?.engineer ?? 0) > 0 || (w.warLedger?.equipment?.[id] ?? 0) > 0, why: stormBlock(w, id)};
}
