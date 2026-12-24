// A friendly bout between two players: one challenges, the other must agree, and each round waits for both orders. Never lethal, no
// stakes: whoever goes down takes the ordinary bout wound. Either may yield, or call it off with nobody hurt; a new day ends it too.
// The rounds are the party combat engine's (tactical/party-combat.js); neither player is shown the other's order until both are in.
import {ACTIONS, createPartyEncounter, resolveCombatRound} from './tactical/party-combat.js';
import {MIN_HEALTH} from './travel-party.js';
import {displayName} from './npc-identity.js';
import {draw} from './variation.js';
const need = (ok, why) => { if (!ok) throw Error(why); };
const ORDERS = ACTIONS.filter(a => a !== 'retreat');
const find = (w, id) => (w.playerBouts ?? []).find(b => (b.a === id || b.b === id) && b.day === w.day) ?? null;
const foe = (b, id) => b.a === id ? b.b : b.a, over = b => b.status === 'over' || b.encounter?.status === 'resolved';
const fit = (w, x) => (w.actors[x]?.health ?? 100) >= MIN_HEALTH;

export function boutBlock(w, id, other, pairBlock) {
  const why = pairBlock(w, id, other); if (why) return why;
  if (!fit(w, id)) return 'You are too badly hurt to spar'; if (!fit(w, other)) return 'They are too badly hurt to spar';
  const mine = find(w, id), theirs = find(w, other);
  return mine && !over(mine) ? 'Finish the bout you have first' : theirs && !over(theirs) ? 'They are already facing someone' : null;
}
export function playerBout(w, id, body, {secret, pairBlock}) {
  if (body.action === 'bout-ask') {
    const why = boutBlock(w, id, body.other, pairBlock); need(!why, why);
    w.playerBouts = (w.playerBouts ?? []).filter(b => b.day === w.day && ![b.a, b.b].some(x => x === id || x === body.other)); w.playerBouts.push({a: id, b: body.other, day: w.day, status: 'asked'});
    return {tell: body.other, note: displayName(w, w.actors[id]) + ' challenges you to a friendly bout'};
  }
  const b = find(w, id); need(b && !over(b), 'No bout is under way'); const other = foe(b, id), me = displayName(w, w.actors[id]);
  if (body.action === 'bout-answer') {
    need(b.status === 'asked' && b.b === id, 'Nobody is waiting for your answer'); need(typeof body.accept === 'boolean', 'Answer yes or no');
    if (!body.accept) { w.playerBouts = w.playerBouts.filter(x => x !== b); return {tell: other, note: me + ' declines the bout'}; }
    const why = pairBlock(w, id, other); need(!why, why); need(fit(w, id) && fit(w, other), 'One of you is too badly hurt to spar');
    b.encounter = createPartyEncounter(w, {id: `players:${w.day}:${b.a}:${b.b}`, mode: 'duel', sideA: [b.a], sideB: [b.b], consent: {[b.a]: true, [b.b]: true}, seed: ''}); b.status = 'active'; b.orders = {};
    return {tell: other, note: me + ' takes up your challenge'};
  }
  if (body.action === 'bout-end') { b.status = 'over'; delete b.orders; return {tell: other, note: 'The bout is called off. Nobody is hurt.'}; }
  if (body.action !== 'bout-order') throw Error('Unknown bout action');
  need(b.status === 'active', 'They have not agreed yet'); need(ORDERS.includes(body.order), 'Unknown combat action'); need(body.round === b.encounter.round, 'That round is already fought'); need(!b.orders[id], 'You have chosen; waiting for them');
  b.orders[id] = body.order; if (body.order !== 'surrender' && !b.orders[other]) return {tell: other};
  const e = b.encounter, orders = {}; for (const x of [b.a, b.b]) orders[x] = {action: b.orders[x] ?? 'block'};
  e.fighters.sort((x, y) => (x.side - y.side) * (e.round % 2 ? -1 : 1)); // they take turns to strike first
  e.seed = String(draw(secret, b.a, w.day, e.id)); try { resolveCombatRound(w, e, orders); } finally { e.seed = ''; }
  b.orders = {}; if (e.status !== 'active') b.status = 'over'; return {tell: other};
}
export function playerBoutView(w, id) {
  const b = find(w, id); if (!b) return null; const other = foe(b, id), name = displayName(w, w.actors[other]);
  if (b.status === 'asked') return {status: b.a === id ? 'asked' : 'invited', other, name};
  const e = b.encounter; if (!e) return null; const mine = b.a === id ? 0 : 1;
  return {status: b.status, other, name, round: e.round, actions: b.status === 'active' ? ORDERS : [], chosen: b.orders?.[id] ?? null, theyChose: !!b.orders?.[other],
    result: b.status !== 'over' ? null : e.status === 'active' ? 'called off' : e.winnerSide === null ? 'draw' : e.winnerSide === mine ? 'won' : 'lost',
    fighters: [...e.fighters].sort((x, y) => (y.id === id) - (x.id === id)).map(f => ({name: displayName(w, w.actors[f.id]), you: f.id === id, hp: f.hp, stamina: f.stamina, weapon: f.weapon, protection: f.protection, status: f.status})), events: e.log.at(-1)?.events ?? []};
}
