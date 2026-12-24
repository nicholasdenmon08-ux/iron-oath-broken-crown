#!/usr/bin/env node
// A ten-against-ten fight on the real rules, written out for a scene to play back (docs/company-combat.md). Invented people only: no
// saved world is read, no player, account or secret is in it.   node scripts/company-fixture.mjs [--seed s] [--out file]
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {WARDROBE} from '../apparel.js';
import {publicLook, TINCTURES} from '../appearance.js';
import {createCompany, companyRound, COMPANY_ORDERS} from '../tactical/company-combat.js';

const KIT = {
  commander: ['great_helm', 'coat_of_plates', 'steel_spaulders', 'vambraces', 'gauntlets', 'mail_chausses', 'riding_boots', 'heraldic_surcoat', 'arming_sword', 'heater_shield'],
  knight: ['nasal_helm', 'mail_hauberk', 'steel_spaulders', 'mail_chausses', 'riding_boots', 'heraldic_surcoat', 'arming_sword', 'heater_shield'],
  poleaxe: ['great_helm', 'mail_hauberk', 'vambraces', 'gauntlets', 'riding_boots', 'heraldic_surcoat', 'pollaxe'],
  axeman: ['kettle_hat', 'padded_gambeson', 'leather_bracers', 'wool_hose', 'turnshoes', 'bearded_axe', 'round_shield'],
  spearman: ['kettle_hat', 'padded_gambeson', 'wool_gloves', 'wool_hose', 'turnshoes', 'war_spear', 'round_shield'],
};
const RANKS = ['commander', 'knight', 'knight', 'poleaxe', 'poleaxe', 'axeman', 'axeman', 'spearman', 'spearman', 'spearman'], SKILL = {commander: 70, knight: 60, poleaxe: 55, axeman: 48, spearman: 45};
const SIDES = [{key: 'north', name: 'House Northwatch', arms: {field: 'argent', other: 'sable', division: 'fess', charge: 'crescent'}}, {key: 'south', name: 'House Southmere', arms: {field: 'azure', other: 'or', division: 'chevron', charge: 'star'}}];
const NAMES = [['Edric', 'Oswin', 'Hale', 'Corwin', 'Tobin', 'Garrick', 'Wulf', 'Perrin', 'Aldous', 'Bram'], ['Lucan', 'Rafe', 'Joss', 'Merrick', 'Dunstan', 'Piers', 'Colm', 'Anselm', 'Hob', 'Wystan']];

export function fixtureWorld() {
  const w = {day: 1, actors: {}, accounts: {}, regions: {field: {name: 'Test field', culture: 'plains'}}, houses: {}, journal: []};
  SIDES.forEach((side, s) => RANKS.forEach((rank, i) => {
    const id = side.key + '-' + (i + 1), items = {}, equipment = {}; for (const type of KIT[rank]) { const slot = WARDROBE[type].slot, key = id + ':' + slot; items[key] = {id: key, type, name: WARDROBE[type].name, durability: 100}; equipment[slot] = key; }
    w.actors[id] = {id, name: (i ? '' : 'Ser ') + NAMES[s][i] + ' of ' + (s ? 'Southmere' : 'Northwatch'), kind: 'npc', alive: true, age: 30, health: 100, skill: SKILL[rank], gold: 0, food: 0, soldiers: 0, regionId: 'field', house: side.name, heraldry: {house: side.key, ...side.arms, colours: {field: TINCTURES[side.arms.field], other: TINCTURES[side.arms.other]}}, items, equipment, trust: {}, military: {doctrine: i % 3 === 0 ? 'assault' : i % 3 === 1 ? 'balanced' : 'defensive'}};
  }));
  return w;
}
// A plan reads the fight and returns each side's order for the round.
const strongest = (e, side) => e.fighters.filter(f => f.side === side && f.status === 'fighting').sort((a, b) => a.hp - b.hp || (a.id < b.id ? -1 : 1))[0]?.id;
export const PLANS = {press: () => ({order: 'press'}), free: () => ({order: 'free'}), hold: () => ({order: 'hold'}), holdThenPress: e => ({order: e.round < 3 ? 'hold' : 'press'}), focus: (e, side) => ({order: 'focus', target: strongest(e, 1 - side)}), withdrawLate: e => ({order: e.round < 5 ? 'free' : 'withdraw'})};
export function runCompany(seed, north = PLANS.holdThenPress, south = PLANS.free) {
  const w = fixtureWorld(), ids = k => RANKS.map((_, i) => k + '-' + (i + 1)), looks = Object.fromEntries(Object.keys(w.actors).map(id => [id, publicLook(w, id)]));
  const enc = createCompany(w, {id: 'fixture:' + seed, sideA: ids('north'), sideB: ids('south'), seed}); const start = structuredClone(enc.fighters), rounds = [];
  while (enc.status === 'active') {
    const orders = [north(enc, 0), south(enc, 1)]; companyRound(w, enc, ...orders); const {round, acts} = enc.log.at(-1);
    rounds.push({round, orders, acts, after: enc.fighters.map(f => ({id: f.id, hp: f.hp, stamina: f.stamina, morale: f.morale, status: f.status}))});
  }
  return {w, enc, start, rounds, looks};
}
export function fixture(seed = 'company-fixture-1') {
  const {w, enc, start, rounds, looks} = runCompany(seed), rule = p => ({source: p, sha256: createHash('sha256').update(readFileSync(new URL('../' + p, import.meta.url))).digest('hex')});
  return {replayVersion: 1, kind: 'skirmish', fixture: 'company-10v10', seed, rules: rule('tactical/party-combat.js'), orderRules: rule('tactical/company-combat.js'), note: 'Invented people. Plays back only: a scene never calculates damage.', orders: COMPANY_ORDERS,
    sides: SIDES.map((s, i) => ({side: i, name: s.name, commander: s.key + '-1'})), fighters: start.map((f, i) => ({id: f.id, side: f.side, place: i % 10, rank: RANKS[i % 10], name: f.name, hp: f.hp, stamina: f.stamina, morale: f.morale, protection: f.protection, weapon: f.weapon, look: looks[f.id]})), rounds,
    outcome: {status: enc.status, winner: enc.winnerSide, rounds: enc.round, fighters: enc.fighters.map(f => ({id: f.id, status: f.status, hp: f.hp, health: w.actors[f.id].health, alive: w.actors[f.id].alive}))}};
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; }, text = JSON.stringify(fixture(arg('seed', 'company-fixture-1')), null, 1), out = arg('out', null);
  if (out) { writeFileSync(out, text + '\n'); console.log(out, text.length + 1, createHash('sha256').update(text + '\n').digest('hex')); } else console.log(text);
}
