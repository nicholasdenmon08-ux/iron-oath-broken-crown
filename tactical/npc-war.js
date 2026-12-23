// Autonomous military life for NPC lords (round 2): recruitment, mobilisation of vassals, campaigning, storming
// walls, suing for a ceasefire when hopelessly outnumbered, and demobilisation in peacetime. Battles between NPC
// armies are fought through the same tactical engine, headless and bounded (24 turns at most), and settled
// exactly like a player's battle: soldiers, prisoners, wounds, equipment history, renown and the chronicle.
//
// The tick is bounded: at most MAX_BATTLES battles and MAX_ACTS other acts per day, and it stops early once its
// time budget is spent. It never touches players, Rowan, canonical or authored characters, or minors, and it
// never moves the clock. Timings are kept in w.npcWar.perf so the cost on the world tick can be watched.
import {engageBlock, fieldBattleHeadless, stormHeadless, stormBlock, inTacticalBattle} from './encounter.js';
import {canSpendTurn, spendTurn} from '../integration.js';
import {pledge} from '../patronage.js';
import {demobilize} from '../demography.js';
import {recruit} from '../world.js';
import {civilEnemies} from '../rebellion.js';

export const NPC_WAR = {MAX_BATTLES: 2, MAX_ACTS: 24, BUDGET_MS: 60, ATTACK_RATIO: 1.2, STORM_RATIO: 2.5, SUE_RATIO: 2.5, TARGET: 60, PEACE_DAYS: 30};
const key = (a, b) => [a, b].sort().join(':');
const sum = x => Object.values(x ?? {}).reduce((n, v) => n + v, 0);
const players = w => new Set(Object.values(w.accounts ?? {}).map(x => x.actorId).filter(Boolean));
export function npcWarState(w) { return w.npcWar ??= {lastDay: -1, log: [], perf: {days: 0, battles: 0, storms: 0, totalMs: 0, maxBattleMs: 0, maxTickMs: 0}, peaceSince: {}}; }

// An NPC lord who may act on their own: adult, alive, free, not a player, not Rowan, not canonical or authored.
export function autonomousLord(w, a, pl = players(w)) {
  return a?.alive && a.kind === 'npc' && !a.accountId && !pl.has(a.id) && a.id !== 'rowan' && !a.canonical && !a.canonKey && (a.age ?? 0) >= 18 && !a.provisionalAge
    && !w.warLedger?.captives?.[a.id] && !w.travel?.[a.id] && !inTacticalBattle(w, a.id) && /^npc-\d+-\d+$/.test(a.id);
}
const home = (w, realm) => Object.values(w.regions).find(r => r.realm === realm);
const atWar = (w, a) => !!a.rebelAgainst || Object.values(w.regions).some(r => r.realm !== a.realm && home(w, a.realm) && w.treaties?.[key(home(w, a.realm).id, r.id)] === 'war');
const enemiesHere = (w, a) => Object.values(w.actors).filter(b => b.id !== a.id && b.alive && b.soldiers > 0 && b.regionId === a.regionId && (b.age ?? 0) >= 18 && !engageBlock(w, a.id, b.id));

export function npcWarTick(w, secret = 'npc-war') {
  const st = npcWarState(w); if (st.lastDay === w.day) return st; st.lastDay = w.day; st.sued ??= {};
  const t0 = performance.now(), pl = players(w), note = (actor, event, data = {}) => { st.log.push({day: w.day, actor, event, ...data}); };
  let battles = 0, acts = 0;
  const over = () => performance.now() - t0 > NPC_WAR.BUDGET_MS;
  const lords = Object.values(w.actors).filter(a => autonomousLord(w, a, pl) && (a.soldiers > 0 || (w.fealty?.[a.id] && atWar(w, a)))).sort((x, y) => x.id.localeCompare(y.id));
  for (const a of lords) {
    if (over() || acts >= NPC_WAR.MAX_ACTS) break;
    if (!autonomousLord(w, a, pl)) continue; // may have been captured or killed by an earlier battle today
    const war = atWar(w, a);
    if (war) delete st.peaceSince[a.id]; else st.peaceSince[a.id] ??= w.day;
    // Storm a besieged town when strong enough (a headless storm on the tactical wall).
    const sg = w.sieges?.[a.regionId];
    if (sg?.id === a.id && battles < NPC_WAR.MAX_BATTLES && !stormBlock(w, a.id) && canSpendTurn(w, a.id)) {
      const men = Object.entries(w.warLedger?.garrisons ?? {}).filter(([pid, g]) => w.geography?.places?.[pid]?.region === a.regionId && g.owner !== a.id).reduce((n, [, g]) => n + sum(g.units), 0);
      if (a.soldiers >= men * NPC_WAR.STORM_RATIO) { const b0 = performance.now(); spendTurn(w, a.id, 'storm the walls'); const r = stormHeadless(w, a.id, secret); battles++; acts++; time(st, b0, 'storms'); note(a.id, 'stormed', {battle: r.id, outcome: r.outcome, siege: r.siege}); continue; }
    }
    // Campaign: meet a weaker hostile NPC army in the same kingdom; sue for a ceasefire if hopelessly outnumbered.
    if (war && a.soldiers > 0) {
      const foes = enemiesHere(w, a).filter(b => autonomousLord(w, b, pl) && !engageBlock(w, a.id, b.id));
      const total = foes.reduce((n, b) => n + b.soldiers, 0), weakest = [...foes].sort((x, y) => x.soldiers - y.soldiers || x.id.localeCompare(y.id))[0];
      if (weakest && battles < NPC_WAR.MAX_BATTLES && a.soldiers >= weakest.soldiers * NPC_WAR.ATTACK_RATIO && canSpendTurn(w, a.id)) {
        const b0 = performance.now(); spendTurn(w, a.id, 'give battle'); const r = fieldBattleHeadless(w, a.id, weakest.id, secret); battles++; acts++; time(st, b0, 'battles');
        note(a.id, 'battle', {battle: r.id, against: weakest.id, outcome: r.outcome, winner: r.winner, turns: r.turns}); continue;
      }
      const strongest = [...foes].sort((x, y) => y.soldiers - x.soldiers || x.id.localeCompare(y.id))[0];
      if (strongest && total >= a.soldiers * NPC_WAR.SUE_RATIO && (st.sued[a.id] ?? -Infinity) <= w.day - 30 && (w.battleCommand?.truces?.[key(a.id, strongest.id)] ?? -1) < w.day) {
        st.sued[a.id] = w.day;
        // The stronger side accepts a ceasefire only if it is itself not bent on battle (it loses the chance).
        if (strongest.soldiers < a.soldiers * 4) { ((w.battleCommand ??= {plans: {}, officers: {}, offers: {}}).truces ??= {})[key(a.id, strongest.id)] = w.day + 30; acts++; note(a.id, 'ceasefire', {with: strongest.id}); continue; }
      }
    }
    // Mobilise: sworn vassals in the same kingdom bring their men to a lord at war.
    if (war) for (const [vid, f] of Object.entries(w.fealty ?? {})) {
      if (acts >= NPC_WAR.MAX_ACTS) break; const v = w.actors[vid];
      if (f.lord === a.id && autonomousLord(w, v, pl) && v.regionId === a.regionId && v.soldiers > 0 && !w.pledges?.[vid] && (f.loyalty ?? 50) >= 50) { try { pledge(w, vid, a.id); acts++; note(vid, 'mobilised', {for: a.id}); } catch {} }
    }
    // Recruit when at war and under strength (sworn lords only, never the common folk), from the lord's own purse (gold goes to the kingdom's treasury).
    if (war && w.fealty?.[a.id] && a.soldiers < NPC_WAR.TARGET && acts < NPC_WAR.MAX_ACTS && canSpendTurn(w, a.id)) {
      const n = Math.min(NPC_WAR.TARGET - a.soldiers, 20), kind = (a.gold ?? 0) >= n * 15 ? 'spear' : 'levy';
      try { recruit(w, a.id, kind, n); spendTurn(w, a.id, 'recruitment'); acts++; note(a.id, 'recruited', {kind, n}); } catch {}
      continue;
    }
    // Demobilise after a month of peace: levies raised here go home to their fields.
    if (!war && a.soldiers > 0 && (a.army?.levy ?? 0) > 0 && w.day - st.peaceSince[a.id] >= NPC_WAR.PEACE_DAYS && !Object.values(w.pledges ?? {}).some(p => p.lord === a.id || p.vassal === a.id)) {
      const n = Math.min(a.army.levy, 20, a.recruitOrigins?.[a.regionId] ?? 0);
      if (n > 0) { try { demobilize(w, a.id, n); acts++; note(a.id, 'demobilised', {n}); } catch {} }
    }
  }
  if (st.log.length > 300) st.log.splice(0, st.log.length - 300);
  const ms = performance.now() - t0; st.perf.days++; st.perf.totalMs = Math.round((st.perf.totalMs + ms) * 10) / 10; st.perf.maxTickMs = Math.max(st.perf.maxTickMs, Math.round(ms * 10) / 10); st.perf.lastTickMs = Math.round(ms * 10) / 10;
  return st;
}
function time(st, b0, kind) { const ms = performance.now() - b0; st.perf[kind]++; st.perf.maxBattleMs = Math.max(st.perf.maxBattleMs, Math.round(ms * 10) / 10); st.perf.battleMs = Math.round(((st.perf.battleMs ?? 0) + ms) * 10) / 10; }
