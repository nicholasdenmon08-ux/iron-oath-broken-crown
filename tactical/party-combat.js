// Recovered unchanged (import paths only) from Gravity's PERSONAL-PARTY-COMBAT-89 draft, dev/slice/party-combat.js in
// iron-oath-wt-westmark-67, sha256 81017a1a1c9107f22d864c9848e934623f0100e4fd78886cf99e47179dd9da62.
// PERSONAL-PARTY-COMBAT-89 (DEV / PRIVATE BENCHMARK — PROVISIONAL):
// Server-authoritative 1v1 consensual duel & 3v3 / 5v5 party road encounter engine.
// Extends existing character wardrobe protection, injuries (life.js), transferGold conservation,
// and chronicles — ZERO client-side damage calculation, ZERO duplicate rewards, adult-only PvP consent.
import {createHash} from 'node:crypto';
import {WARDROBE} from '../apparel.js';
import {injure} from '../life.js';
import {transferGold} from '../integration.js';
import {displayName} from '../npc-identity.js';
import {hiddenHeirs} from '../heir-privacy.js';

export const PARTY_COMBAT_VERSION = 1;
export const ACTIONS = Object.freeze(['attack', 'heavy', 'block', 'parry', 'dodge', 'recover', 'surrender', 'retreat']);
const STAMINA_COST = Object.freeze({attack: 14, heavy: 26, block: 8, parry: 12, dodge: 18, recover: -28, surrender: 0, retreat: 10});

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const roll = seed => createHash('sha256').update(String(seed)).digest().readUInt32BE(0) / 2 ** 32;

function equipProfile(a) {
  let protection = 0, weapon = 'Sidearm', weaponPower = 12;
  for (const [slot, itemId] of Object.entries(a?.equipment ?? {})) {
    const it = a?.items?.[itemId], spec = WARDROBE[it?.type];
    if (!it || !spec || (it.durability ?? 100) <= 0) continue;
    protection += spec.protection ?? 0;
    if (slot === 'main' || slot === 'weapon') { weapon = it.name ?? spec.name ?? it.type; weaponPower = 14 + (spec.attack ?? spec.protection ?? 4); }
  }
  return {protection: Math.min(25, protection), weapon, weaponPower};
}

function makeFighter(w, id, side) {
  const a = w.actors?.[id];
  if (!a?.alive) throw Error('Living fighter required: ' + id);
  const eq = equipProfile(a);
  return {
    id: a.id, name: displayName(w, a), side, kind: a.kind,
    hp: clamp(a.health ?? 100, 10, 100), maxHp: 100,
    stamina: 100, maxStamina: 100,
    morale: 85, skill: clamp(a.skill ?? 50, 10, 100),
    protection: eq.protection, weapon: eq.weapon, weaponPower: eq.weaponPower,
    status: 'fighting', // 'fighting' | 'down' | 'surrendered' | 'retreated'
    lastAction: 'idle',
  };
}

// Consensual PvP duel & anti-grief validation (adults >= 18 only; players must mutually consent).
export function createPartyEncounter(w, {
  id, mode = 'duel', // 'duel' (1v1) | 'party' (3v3 / 5v5)
  sideA = [], sideB = [],
  stakeGold = 0, lethal = false,
  consent = {}, seed = 'party-combat-89',
} = {}) {
  if (!sideA.length || !sideB.length) throw Error('Both sides require fighters');
  const maxPerSide = mode === 'duel' ? 1 : 5;
  if (sideA.length > maxPerSide || sideB.length > maxPerSide) throw Error(`Max ${maxPerSide} fighters per side for ${mode}`);

  const allIds = [...sideA, ...sideB];
  if (new Set(allIds).size !== allIds.length) throw Error('Duplicate fighter in encounter');
  for (const fid of allIds) {
    const a = w.actors?.[fid];
    if (!a?.alive || (a.age ?? 0) < 18 || a.provisionalAge) throw Error('Only living adult fighters may enter combat');
  }
  // PvP mutual consent & anti-grief: if both sides include players, every player must explicitly consent
  const playersA = sideA.filter(x => w.actors[x].kind === 'player');
  const playersB = sideB.filter(x => w.actors[x].kind === 'player');
  if (playersA.length && playersB.length) {
    for (const pid of [...playersA, ...playersB]) {
      if (consent[pid] !== true) throw Error('Mutual PvP consent required from all player participants');
    }
  }
  if (stakeGold > 0) {
    if ((w.actors[sideA[0]].gold ?? 0) < stakeGold || (w.actors[sideB[0]].gold ?? 0) < stakeGold) {
      throw Error('Insufficient gold to cover duel stake');
    }
  }

  return {
    v: PARTY_COMBAT_VERSION,
    id: id ?? `pc:${w.day}:${sideA[0]}:${sideB[0]}`,
    mode, seed, day: w.day, round: 0,
    stakeGold: Math.max(0, Math.floor(stakeGold)),
    lethal: Boolean(lethal),
    status: 'active', // 'active' | 'resolved'
    winnerSide: null,
    settled: false,
    fighters: [...sideA.map(x => makeFighter(w, x, 0)), ...sideB.map(x => makeFighter(w, x, 1))],
    log: [],
  };
}

// Server-authoritative round resolution: block/parry/dodge/stamina, NPC morale & surrender/retreat.
export function resolveCombatRound(w, enc, orders = {}) {
  if (enc.status !== 'active') throw Error('Encounter already resolved');
  enc.round++;
  const roundEvents = [];
  const activeOf = side => enc.fighters.filter(f => f.side === side && f.status === 'fighting');

  // Auto-select sensible NPC actions (including morale-based surrender/retreat when broken)
  const chosen = {};
  for (const f of enc.fighters) {
    if (f.status !== 'fighting') continue;
    const req = orders[f.id];
    if (req) {
      if (!ACTIONS.includes(req.action)) throw Error('Invalid combat action: ' + req.action);
      chosen[f.id] = req;
    } else if (f.kind === 'npc') {
      const foes = activeOf(1 - f.side);
      if (f.morale <= 22 || f.hp <= 18) chosen[f.id] = {action: f.hp <= 15 ? 'surrender' : 'retreat'};
      else if (f.stamina < 20) chosen[f.id] = {action: 'recover'};
      else chosen[f.id] = {action: roll(`${enc.seed}:${enc.round}:${f.id}`) < 0.28 ? 'block' : 'attack', target: foes[0]?.id};
    } else {
      chosen[f.id] = {action: 'block'};
    }
  }

  // Apply stamina & defensive/yield actions first
  for (const f of enc.fighters) {
    if (f.status !== 'fighting') continue;
    const o = chosen[f.id];
    let act = o.action;
    const cost = STAMINA_COST[act] ?? 0;
    if (cost > 0 && f.stamina < cost) act = 'recover';
    f.stamina = clamp(f.stamina - (STAMINA_COST[act] ?? 0), 0, f.maxStamina);
    f.lastAction = act;
    if (act === 'surrender') { f.status = 'surrendered'; roundEvents.push(`${f.name} yielded`); }
    else if (act === 'retreat') { f.status = 'retreated'; roundEvents.push(`${f.name} retreated from the fight`); }
  }

  // Resolve attacks strictly server-side
  for (const f of enc.fighters) {
    if (f.status !== 'fighting' || !['attack', 'heavy'].includes(f.lastAction)) continue;
    const foes = activeOf(1 - f.side);
    const t = foes.find(x => x.id === chosen[f.id]?.target) ?? foes[0];
    if (!t) continue;
    const r = roll(`${enc.seed}:${enc.round}:${f.id}:${t.id}`);
    const baseDmg = Math.round((f.weaponPower + f.skill * 0.12) * (f.lastAction === 'heavy' ? 1.35 : 1.0) * (0.85 + r * 0.3));

    if (t.lastAction === 'dodge' && r < 0.65) {
      roundEvents.push(`${t.name} dodged ${f.name}\u2019s ${f.weapon} strike`);
      continue;
    }
    if (t.lastAction === 'parry' && r < 0.55) {
      const counter = Math.max(4, Math.round(t.weaponPower * 0.45));
      f.hp = Math.max(0, f.hp - counter);
      f.morale = clamp(f.morale - 8, 0, 100);
      roundEvents.push(`${t.name} parried ${f.name} and countered for ${counter}`);
      if (f.hp === 0) { f.status = 'down'; roundEvents.push(`${f.name} went down`); }
      continue;
    }
    const blockMit = t.lastAction === 'block' ? 0.45 : 1.0;
    const dmg = Math.max(2, Math.round(baseDmg * blockMit * (1 - t.protection / 65)));
    t.hp = Math.max(0, t.hp - dmg);
    t.morale = clamp(t.morale - Math.ceil(dmg * 0.6), 0, 100);
    roundEvents.push(`${f.name} struck ${t.name} (${f.lastAction}, -${dmg} hp)`);
    if (t.hp === 0) { t.status = 'down'; roundEvents.push(`${t.name} fell unable to continue`); }
  }

  enc.log.push({round: enc.round, events: roundEvents});

  // Check end condition & settle authoritative stakes, injuries & chronicle ONCE (zero duplicate rewards)
  const aLeft = activeOf(0).length, bLeft = activeOf(1).length;
  if (aLeft === 0 || bLeft === 0 || enc.round >= 20) {
    enc.status = 'resolved';
    enc.winnerSide = aLeft > bLeft ? 0 : (bLeft > aLeft ? 1 : null);
    settlePartyEncounter(w, enc);
  }
  return enc;
}

function settlePartyEncounter(w, enc) {
  if (enc.settled) return;
  enc.settled = true;

  // Apply authoritative wounds to downed fighters via life.js
  for (const f of enc.fighters) {
    if (f.status === 'down' && w.actors?.[f.id]?.alive) {
      injure(w, f.id, `${enc.mode} wound`, enc.lethal ? 30 : 12);
    }
  }
  // Conserved stake transfer (zero gold printed)
  if (enc.winnerSide !== null && enc.stakeGold > 0) {
    const winLead = enc.fighters.find(f => f.side === enc.winnerSide);
    const loseLead = enc.fighters.find(f => f.side === (1 - enc.winnerSide));
    if (winLead && loseLead && (w.actors[loseLead.id]?.gold ?? 0) >= enc.stakeGold) {
      transferGold(w, 'actor:' + loseLead.id, 'actor:' + winLead.id, enc.stakeGold, `${enc.mode} stake`);
    }
  }
  // Record verified chronicle entry (redacting concealed heirs)
  const hidden = hiddenHeirs(w, null);
  const winLead = enc.winnerSide !== null ? enc.fighters.find(f => f.side === enc.winnerSide) : null;
  w.chronicles ??= {known: {}, events: [], serial: 0};
  w.chronicles.events.push({
    id: ++w.chronicles.serial, day: w.day, type: `personal-${enc.mode}`,
    actor: winLead && !hidden.has(winLead.id) ? winLead.id : null,
    name: winLead && !hidden.has(winLead.id) ? winLead.name : 'A duel participant',
    related: enc.fighters.filter(f => f.id !== winLead?.id && !hidden.has(f.id)).map(f => f.id),
    encounterId: enc.id, winnerSide: enc.winnerSide,
  });
}
