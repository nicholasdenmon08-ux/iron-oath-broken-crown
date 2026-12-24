// Recovered from Gravity's PERSONAL-PARTY-COMBAT-89 draft, dev/slice/party-combat.js in
// iron-oath-wt-westmark-67, sha256 81017a1a1c9107f22d864c9848e934623f0100e4fd78886cf99e47179dd9da62.
// Changed since: NPC decisions (npcOrder), command experience counts as skill, and party rounds roll for initiative.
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
    morale: 85, skill: clamp((a.skill ?? 50) + Math.round((a.military?.experience ?? 0) * 0.3), 10, 100),
    doctrine: a.military?.doctrine ?? 'balanced', lastTarget: null,
    protection: eq.protection, weapon: eq.weapon, weaponPower: eq.weaponPower,
    status: 'fighting', // 'fighting' | 'down' | 'surrendered' | 'retreated'
    lastAction: 'idle',
  };
}

// Consensual PvP duel & anti-grief validation (adults >= 18 only; players must mutually consent).
const LIMITS = new Map([['duel', 1], ['party', 5], ['company', 10]]); // fighters a side; no player route starts a company
export function createPartyEncounter(w, {
  id, mode = 'duel', // 'duel' (1v1) | 'party' (3v3 / 5v5) | 'company' (up to 10 a side, tactical/company-combat.js)
  sideA = [], sideB = [],
  stakeGold = 0, lethal = false,
  consent = {}, seed = 'party-combat-89',
} = {}) {
  if (!sideA.length || !sideB.length) throw Error('Both sides require fighters');
  const maxPerSide = LIMITS.get(mode); if (!maxPerSide) throw Error('Unknown kind of fight');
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

// What an NPC decides for itself, from what it could see: everyone's condition and last round's blows. It never reads
// an opponent's order for this round. `taken` counts the blows its own side has already aimed at each foe.
function npcOrder(enc, f, allies, foes, taken) {
  const chance = part => roll(`${enc.seed}:${enc.round}:${f.id}:${part}`);
  if (f.morale <= 22 || f.hp <= 18) return {action: f.hp <= 15 ? 'surrender' : 'retreat'};
  const threats = foes.filter(x => x.lastTarget === f.id).length;
  if (f.stamina < 20 || (f.stamina < 40 && !threats)) return {action: 'recover'};
  const guard = ({assault: 0.15, defensive: 0.42}[f.doctrine] ?? 0.25) + (f.hp < 45 ? 0.15 : 0) + (threats > 1 ? 0.12 : 0);
  if (chance('guard') < guard) return {action: f.hp < 40 && f.stamina >= 40 ? 'dodge' : threats === 1 && f.stamina >= 60 ? 'parry' : 'block'};
  // Press the weakest, relieve a hurt ally, stay on the same foe, and do not all crowd one person.
  const worth = x => (100 - x.hp) + x.protection * -0.5 + (x.id === f.lastTarget ? 10 : 0) - 18 * (taken[x.id] ?? 0) +
    (allies.some(y => y !== f && y.hp < 45 && y.id === x.lastTarget) ? 25 : 0) + chance('eye:' + x.id) * 12;
  const target = foes.map(x => [worth(x), x]).sort((a, b) => b[0] - a[0])[0]?.[1];
  const opening = target && (target.hp <= 30 || target.stamina < 20);
  return {action: f.stamina >= 60 && chance('heavy') < (opening ? 0.6 : f.doctrine === 'assault' ? 0.3 : 0.12) ? 'heavy' : 'attack', target: target?.id};
}

// Server-authoritative round resolution: block/parry/dodge/stamina, NPC morale & surrender/retreat.
export function resolveCombatRound(w, enc, orders = {}) {
  if (enc.status !== 'active') throw Error('Encounter already resolved');
  enc.round++;
  const roundEvents = [], acts = enc.mode === 'company' ? [] : null; // acts: each blow as data, for a scene to play back
  const act = (by, action, target, result, damage = 0, struck = target) => acts?.push({by: by.id, action, target: target?.id ?? null, result, damage, ...(struck ? {struck: struck.id, hp: struck.hp, status: struck.status} : {})});
  const activeOf = side => enc.fighters.filter(f => f.side === side && f.status === 'fighting');

  // Auto-select sensible NPC actions (including morale-based surrender/retreat when broken)
  const chosen = {}, taken = [{}, {}];
  for (const f of enc.fighters) {
    if (f.status !== 'fighting') continue;
    const req = orders[f.id];
    if (req) {
      if (!ACTIONS.includes(req.action)) throw Error('Invalid combat action: ' + req.action);
      chosen[f.id] = req;
    } else if (f.kind === 'npc') {
      chosen[f.id] = npcOrder(enc, f, activeOf(f.side), activeOf(1 - f.side), taken[f.side]);
    } else {
      chosen[f.id] = {action: 'block'};
    }
    const aim = chosen[f.id].target;
    if (aim) taken[f.side][aim] = (taken[f.side][aim] ?? 0) + 1;
  }

  // Apply stamina & defensive/yield actions first
  for (const f of enc.fighters) {
    if (f.status !== 'fighting') continue;
    const o = chosen[f.id];
    let move = o.action;
    const cost = STAMINA_COST[move] ?? 0;
    if (cost > 0 && f.stamina < cost) move = 'recover';
    f.stamina = clamp(f.stamina - (STAMINA_COST[move] ?? 0), 0, f.maxStamina);
    f.lastAction = move;
    if (move === 'surrender') { f.status = 'surrendered'; roundEvents.push(`${f.name} yielded`); act(f, 'surrender', null, 'yielded'); }
    else if (move === 'retreat') { f.status = 'retreated'; roundEvents.push(`${f.name} retreated from the fight`); act(f, 'retreat', null, 'withdrew'); }
    else if (!['attack', 'heavy'].includes(f.lastAction)) act(f, f.lastAction, null, 'ready');
  }

  // Resolve attacks strictly server-side. In a party neither side always strikes first: each round rolls for initiative.
  const order = enc.mode !== 'duel' ? enc.fighters.map(f => [roll(`${enc.seed}:${enc.round}:${f.id}:initiative`), f]).sort((a, b) => a[0] - b[0]).map(x => x[1]) : enc.fighters;
  for (const f of enc.fighters) f.lastTarget = null;
  for (const f of order) {
    if (f.status !== 'fighting' || !['attack', 'heavy'].includes(f.lastAction)) continue;
    const foes = activeOf(1 - f.side);
    const t = foes.find(x => x.id === chosen[f.id]?.target) ?? foes[0];
    if (!t) continue;
    f.lastTarget = t.id;
    const r = roll(`${enc.seed}:${enc.round}:${f.id}:${t.id}`);
    const baseDmg = Math.round((f.weaponPower + f.skill * 0.12) * (f.lastAction === 'heavy' ? 1.35 : 1.0) * (0.85 + r * 0.3));

    if (t.lastAction === 'dodge' && r < 0.65) {
      roundEvents.push(`${t.name} dodged ${f.name}\u2019s ${f.weapon} strike`);
      act(f, f.lastAction, t, 'dodged');
      continue;
    }
    if (t.lastAction === 'parry' && r < 0.55) {
      const counter = Math.max(4, Math.round(t.weaponPower * 0.45));
      f.hp = Math.max(0, f.hp - counter);
      f.morale = clamp(f.morale - 8, 0, 100);
      roundEvents.push(`${t.name} parried ${f.name} and countered for ${counter}`);
      if (f.hp === 0) { f.status = 'down'; roundEvents.push(`${f.name} went down`); }
      act(f, f.lastAction, t, 'parried', counter, f);
      continue;
    }
    const blockMit = t.lastAction === 'block' ? 0.45 : 1.0;
    const dmg = Math.max(2, Math.round(baseDmg * blockMit * (1 - t.protection / 65)));
    t.hp = Math.max(0, t.hp - dmg);
    t.morale = clamp(t.morale - Math.ceil(dmg * 0.6), 0, 100);
    roundEvents.push(`${f.name} struck ${t.name} (${f.lastAction}, -${dmg} hp)`);
    if (t.hp === 0) { t.status = 'down'; roundEvents.push(`${t.name} fell unable to continue`); }
    act(f, f.lastAction, t, t.lastAction === 'block' ? 'blocked' : 'hit', dmg);
  }

  enc.log.push({round: enc.round, events: roundEvents, ...(acts ? {acts} : {})});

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
