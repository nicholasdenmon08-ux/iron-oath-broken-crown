// Wars between kingdoms, from their cause to their settlement (Sprint 141, phase 2). strategy.js, layers.js and tactical/ still move
// armies, besiege and fight; this module says why a war is fought, who answers for it, what taking a kingdom means and how it ends.
//  - A war has a cause and a goal. A war without one is possible and is punished: other rulers and one's own vassals remember.
//  - Taking a kingdom is OCCUPATION, not sovereignty. The holder rules (region.owner), but the sovereign keeps the right
//    (region.occupation) until a peace cedes it or the people come to accept the new rule. Inhabitants, institutions, estates and
//    trade are untouched: nothing here moves or replaces them.
//  - Peace has terms: reparations, cession, restoration, prisoners, a truce. Broken terms and truces are recorded betrayals.
//  - Crowns without a player act too, within their means: they need a cause, food, gold and an adult captain who really exists.
//    Soldiers are recruited from the kingdom's people and paid. Nobody and no coin is created.
// RIGHT OF ABSENCE (crowns may attack a player's kingdom only while its ruler is present; approved 2026-12-23): no crown declares on,
// marches against, gives battle to or besieges an absent player; a siege stands idle until they return; no rising unseats one who is
// absent; occupation never turns into sovereignty by time alone; and a peace never binds a player who has not accepted it.
import {declareWar, march, marchPlan} from './strategy.js';
import {transferGold} from './integration.js';
import {recordDisplacement} from './succession.js';
import {normalizeArmy, detach} from './army.js';
import {rejoin} from './companies.js';
import {recruit} from './world.js';
import {demographics, releaseMobilized} from './demography.js';
import {pledge} from './patronage.js';
import {adjustTrust} from './society-common.js';
import {socialTrust} from './trust-store.js';
import {characterAbsent, controllingAccount} from './absence.js';
import {civilEnemies} from './rebellion.js';
import {treasuryGoal, treasuryReserve, HOUSEHOLD} from './public-finance.js';
import {autonomousLord} from './tactical/npc-war.js';
import {dutyBlock} from './travel-party.js';
import {draw} from './variation.js';

// Provisional balance for Nicholas and Sid.
export const WAR = Object.freeze({grievance: 100, truceDays: 360, warYear: 360, tired: 180, council: 28, men: 60, share: 1 / 2, march: 40,
  foodDays: 90, retaliation: 150, mostQuarrel: .6, hungryDays: 30, plentyDays: 150, rival: 35, unrest: 45, deserters: .05, instalments: 12, accepted: 80, acceptDays: 360, quarrel: .1, rising: 10, risingUnrest: 70, holdMen: 50, noCause: 15, betrayal: 25});
export const CAUSES = Object.freeze({
  reclaim: {label: 'to recover a kingdom taken from its sovereign', goal: 'restore'}, succession: {label: 'a claim of blood', goal: 'cede'},
  betrayal: {label: 'a broken peace', goal: 'reparations'}, ally: {label: 'in defence of an ally', goal: 'reparations'},
  grievance: {label: 'long-standing injuries across the border', goal: 'reparations'}, conquest: {label: 'without a lawful cause', goal: 'cede'}});
export const STANCES = Object.freeze({garrison: 'Hold it by force', conciliate: 'Win the people over (costs gold)', requisition: 'Take what the war needs'});
export const wars = w => w.realmWars ??= {serial: 0, records: {}, grievances: {}, truces: {}, debts: [], breaches: [], history: []};
const key = (a, b) => [a, b].sort().join(':');
const need = (ok, m) => { if (!ok) throw Error(m); };
const clamp = n => Math.max(0, Math.min(100, n));
const lord = (w, id) => { const a = w.actors[id]; return a?.alive && (a.kind === 'authority' || a.age >= 18) && !w.warLedger?.captives?.[id] ? a : null; };
const isPlayer = (w, id) => w.actors[id]?.kind === 'player' || !!controllingAccount(w, id);
const autonomous = (w, id) => !!lord(w, id) && !isPlayer(w, id) && id !== 'rowan';
const kingdoms = w => Object.values(w.regions);
export const homeOf = (w, id) => kingdoms(w).find(r => r.realm === w.actors[id]?.realm && r.owner === id) ?? kingdoms(w).find(r => r.owner === id) ?? null;
const seat = (w, realm) => kingdoms(w).find(r => r.realm === realm) ?? null;
export const warBetween = (w, a, b) => Object.values(w.realmWars?.records ?? {}).find(x => x.status === 'active' && key(x.attacker, x.defender) === key(a, b)) ?? null;
const activeWars = (w, region) => Object.values(w.realmWars?.records ?? {}).filter(x => x.status === 'active' && [x.attacker, x.defender].includes(region));
const sideOf = (war, region) => war.attacker === region ? 'attacker' : war.defender === region ? 'defender' : null;
const speaks = (w, war, id) => war.rulers.attacker === id ? 'attacker' : war.rulers.defender === id ? 'defender' : null;

// One line in the war's own history and, for what the world would talk about, in the public chronicle.
export function tell(w, type, actor, data = {}, open = true) {
  const s = wars(w), a = w.actors[actor]; s.history.push({day: w.day, type, actor, ...data}); if (s.history.length > 400) s.history.shift();
  if (open) { w.chronicles ??= {known: {}, events: [], serial: 0}; w.chronicles.serial ??= w.chronicles.events.length; w.chronicles.events.push({id: ++w.chronicles.serial, day: w.day, type, actor: a?.id ?? null, name: a?.name ?? 'The crown', related: [], ...data}); }
}
const notice = (w, id, text) => { if (w.actors[id]) (w.notices ??= []).push({actor: id, day: w.day, text}); };

// ---- Causes ------------------------------------------------------------------------------------------------------
export function grieve(w, from, to, n, why) { const g = wars(w).grievances, k = from + '>' + to, x = g[k] ??= {level: 0, reasons: {}}; x.level = Math.min(200, x.level + n); x.reasons[why] = (x.reasons[why] ?? 0) + n; }
const grievance = (w, from, to) => w.realmWars?.grievances?.[from + '>' + to] ?? null;
// Every lawful cause this ruler has against that kingdom now, strongest first.
export function causesOf(w, id, to) {
  const r = w.regions[to], home = homeOf(w, id), out = []; if (!r || !home || r.owner === id) return out;
  if (r.occupation?.sovereign === id || (w.displacedDynasties ?? []).some(d => d.region === to && d.former === id && !d.restored && !d.renounced)) out.push('reclaim');
  if (w.claims?.[to]?.rivals?.includes(id) || Object.values(w.succession?.claims ?? {}).some(c => c.claimant === id && c.region === to && c.status === 'active')) out.push('succession');
  if ((w.realmWars?.breaches ?? []).some(b => b.by === to && b.against === home.id && w.day - b.day <= WAR.warYear)) out.push('betrayal');
  if (kingdoms(w).some(q => w.treaties?.[key(q.id, home.id)] === 'alliance' && activeWars(w, q.id).some(x => x.attacker === to && x.defender === q.id))) out.push('ally');
  if ((grievance(w, home.id, to)?.level ?? 0) >= WAR.grievance) out.push('grievance');
  return out;
}
export function warBlock(w, id, from, to) {
  const a = lord(w, id), f = w.regions[from], t = w.regions[to];
  if (!a) return 'Only a free adult ruler can declare war';
  if (!f || f.owner !== id) return 'You do not rule ' + (f?.name ?? 'that kingdom');
  if (!t || from === to) return 'Choose another kingdom';
  if (t.owner === id) return t.name + ' is already in your hands';
  if (w.treaties?.[key(from, to)] === 'war') return 'You are already at war with ' + t.name;
  return null;
}
export const truceUntil = (w, a, b) => { const t = w.realmWars?.truces?.[key(a, b)]; return t >= w.day ? t : null; };

export function declare(w, id, {from, to, cause} = {}) {
  const why = warBlock(w, id, from, to); need(!why, why);
  const lawful = causesOf(w, id, to), chosen = cause ?? lawful[0] ?? 'conquest';
  need(CAUSES[chosen], 'Unknown cause'); need(chosen === 'conquest' || lawful.includes(chosen), 'You have no such cause against ' + w.regions[to].name);
  const s = wars(w), until = truceUntil(w, from, to), allied = w.treaties?.[key(from, to)] === 'alliance';
  const kin = kinTie(w, from, to);
  if (until || allied || kin) betray(w, from, to, until ? 'broke a sworn truce' : allied ? 'made war on an ally' : 'made war on their own kin by marriage'); // possible, and remembered
  if (chosen === 'conquest') { for (const r of kingdoms(w)) if (r.owner !== id) adjustTrust(w, r.owner, id, -WAR.noCause); strain(w, id, 10); w.regions[from].unrest = clamp((w.regions[from].unrest ?? 0) + 10); }
  declareWar(w, from, to); delete s.truces[key(from, to)];
  const war = s.records[++s.serial] = {id: String(s.serial), attacker: from, defender: to, rulers: {attacker: id, defender: w.regions[to].owner}, cause: chosen, goal: CAUSES[chosen].goal, day: w.day, status: 'active', offer: null, taken: [], captains: {}, spent: {}};
  tell(w, 'war-declared', id, {war: war.id, from, to, cause: CAUSES[chosen].label});
  notice(w, war.rulers.defender, w.actors[id].name + ' has declared war on ' + w.regions[to].name + ', ' + CAUSES[chosen].label + '.');
  return war;
}
export function betray(w, by, against, what) {
  const s = wars(w), id = w.regions[by].owner; s.breaches.push({by, against, ruler: id, day: w.day, what}); if (s.breaches.length > 100) s.breaches.shift();
  for (const r of kingdoms(w)) if (r.owner !== id) adjustTrust(w, r.owner, id, r.id === against ? -2 * WAR.betrayal : -WAR.betrayal);
  strain(w, id, 15); grieve(w, against, by, 60, 'betrayal'); tell(w, 'oath-broken', id, {from: by, to: against, what});
}
const strain = (w, id, n) => { for (const f of Object.values(w.fealty ?? {})) if (f.lord === id) f.loyalty = clamp((f.loyalty ?? 50) - n); };

// ---- Taking and holding a kingdom --------------------------------------------------------------------------------
// The one way a kingdom changes hands by arms (layers.js siegeTick and tactical/encounter.js settleSiege).
export function takeRegion(w, r, captainId) {
  const a = w.actors[captainId], former = r.owner, civil = civilEnemies(w, captainId, former), successor = civil ? captainId : (w.fealty?.[captainId]?.lord ?? captainId);
  const occ = r.occupation, sovereign = occ?.sovereign ?? former;
  if (former !== successor) recordDisplacement(w, r, former, successor);
  r.owner = successor; r.unrest = clamp((r.unrest ?? 0) + 25);
  if (former === successor) return successor;
  if (civil) { delete r.occupation; tell(w, 'throne-taken', successor, {region: r.id, former}); return successor; } // a civil war decides the crown itself
  const freed = successor === sovereign || w.fealty?.[successor]?.lord === sovereign;
  if (freed) { r.owner = sovereign; delete r.occupation; r.unrest = clamp(r.unrest - 35); tell(w, 'kingdom-freed', sovereign, {region: r.id, from: former}); }
  else {
    const mine = homeOf(w, successor), war = mine && warBetween(w, mine.id, r.id), claim = ['succession', 'reclaim'].includes(war?.cause);
    r.occupation = {sovereign, holder: successor, captain: captainId, since: w.day, war: war?.id ?? null, stance: 'garrison', consent: claim ? 45 : 25};
    war?.taken.push({region: r.id, by: successor, day: w.day}); tell(w, 'kingdom-occupied', successor, {region: r.id, former});
    notice(w, former, 'Your kingdom of ' + r.name + ' is occupied. The right to it remains yours until a peace gives it up.');
  }
  return r.owner;
}
// Soldiers in the kingdom who answer to its holder (their own men, sworn lords' men and garrisons there).
export function holdingForce(w, r) {
  const mine = id => id === r.owner || w.fealty?.[id]?.lord === r.owner;
  return Object.values(w.actors).reduce((n, a) => n + (a.alive && a.soldiers > 0 && a.regionId === r.id && !w.travel?.[a.id] && mine(a.id) ? a.soldiers : 0), 0) +
    Object.entries(w.castles ?? {}).reduce((n, [p, c]) => n + (w.geography?.places?.[p]?.region === r.id && mine([w.geography.places[p].owner, w.geography.places[p].governor].find(x => w.actors[x]?.alive) ?? r.owner) ? (c.guards ?? []).filter(g => g.arrives <= w.day && w.actors[g.id]?.alive).length : 0), 0) +
    Object.entries(w.warLedger?.garrisons ?? {}).reduce((n, [p, g]) => n + (w.geography?.places?.[p]?.region === r.id && mine(g.owner) ? Object.values(g.units).reduce((x, y) => x + y, 0) : 0), 0);
}
// What a sworn field army in the besieged kingdom is worth to its walls each day (layers.js siegeTick).
export const relief = (w, r) => activeWars(w, r.id).length ? Math.floor(holdingForce(w, r) / 20) : 0;
// Whether this kingdom itself is a theatre of war (legacy.js): with a recorded war, only where enemy soldiers really stand.
export function ravaged(w, region) {
  const mine = activeWars(w, region); if (!mine.length) return true;
  return !!w.sieges?.[region] || Object.values(w.actors).some(a => a.alive && a.soldiers > 0 && a.regionId === region && !w.travel?.[a.id] && mine.some(x => a.realm === w.regions[x.attacker === region ? x.defender : x.attacker]?.realm));
}
function occupationWeek(w, r) {
  const o = r.occupation; if (!o) return;
  if (r.owner !== o.holder) { if (r.owner === o.sovereign) { delete r.occupation; return; } o.holder = r.owner; } // passed on by inheritance or grant
  if (!w.actors[o.sovereign]?.alive) o.sovereignGone = true;
  const force = holdingForce(w, r), home = homeOf(w, o.holder), hungry = r.foodSupply < r.foodDemand; let d = (r.unrest ?? 0) < 40 ? 1 : 0, calm = 0;
  if (o.stance === 'conciliate') { const n = Math.min(40, Math.max(0, (home?.treasury ?? 0) - treasuryReserve(home ?? r))); if (n > 0 && home !== r) { demographics(r).purse ??= 0; transferGold(w, 'region:' + home.id, 'commons:' + r.id, n, 'relief of an occupied kingdom'); } d += n >= 20 ? 3 : 0; calm = n >= 20 ? 3 : 0; }
  else if (o.stance === 'requisition') { const n = Math.min(100, Math.floor(r.treasury / 10)); if (n > 0 && home && home !== r) transferGold(w, 'region:' + r.id, 'region:' + home.id, n, 'war requisition'); d -= 4; calm = -4; }
  else { d -= 1; calm = force >= WAR.holdMen ? 4 : 0; }
  if (hungry) d -= 3; if ((r.tax ?? 5) > 10) d -= 2; if (force < 20) calm -= 3;
  o.consent = clamp(o.consent + d); r.unrest = clamp((r.unrest ?? 0) - calm);
  // Time alone never takes a player's crown: only terms they accept, or their own choice, can give it up.
  if (o.consent >= WAR.accepted && !isPlayer(w, o.sovereign) && w.day - o.since >= WAR.acceptDays && !activeWars(w, r.id).length) { delete r.occupation; tell(w, 'rule-accepted', r.owner, {region: r.id, former: o.sovereign}); return; }
  if (o.consent <= 20 && o.warned !== true) { o.warned = true; notice(w, o.holder, 'The people of ' + r.name + ' are close to rising against you.'); }
  if (o.consent <= WAR.rising && r.unrest >= WAR.risingUnrest && force < WAR.holdMen && lord(w, o.sovereign) && !characterAbsent(w, o.holder)) {
    recordDisplacement(w, r, r.owner, o.sovereign); r.owner = o.sovereign; delete r.occupation; r.unrest = clamp(r.unrest - 40); tell(w, 'people-rose', o.sovereign, {region: r.id, against: o.holder}); notice(w, o.holder, r.name + ' has risen and restored its sovereign.');
  }
}

// ---- Peace -------------------------------------------------------------------------------------------------------
// How the war stands for one side, -100..100: kingdoms held, men in the field, and weariness that favours nobody.
export function standing(w, war, side) {
  const mine = war[side], theirs = war[side === 'attacker' ? 'defender' : 'attacker'], held = r => w.regions[r]?.occupation?.war === war.id;
  const men = realm => Object.values(w.actors).reduce((n, a) => n + (a.alive && a.soldiers > 0 && a.realm === realm ? a.soldiers : 0), 0);
  const x = men(w.regions[mine].realm), y = men(w.regions[theirs].realm);
  return Math.max(-100, Math.min(100, (held(theirs) ? 60 : 0) - (held(mine) ? 60 : 0) + Math.round(40 * (x - y) / Math.max(20, x + y))));
}
const LIMIT = 5000;
export function termsBlock(w, war, side, t) {
  const other = side === 'attacker' ? 'defender' : 'attacker', gold = t.reparations ?? 0;
  if (!Number.isSafeInteger(gold) || Math.abs(gold) > LIMIT) return 'Reparations are whole gold, at most ' + LIMIT;
  for (const x of [...(t.cede ?? []), ...(t.restore ?? [])]) if (w.regions[x]?.occupation?.war !== war.id) return 'Only a kingdom occupied in this war can be ceded or restored';
  if ((t.cede ?? []).some(x => (t.restore ?? []).includes(x))) return 'A kingdom is either ceded or restored';
  if (!w.regions[war[side]] || !w.regions[war[other]]) return 'No such kingdom';
  return null;
}
// Terms are written from the side that offers them: positive reparations are paid TO it, negative BY it.
export function offerPeace(w, id, warId, terms = {}) {
  const war = wars(w).records[warId]; need(war?.status === 'active', 'That war is over'); const side = speaks(w, war, id); need(side && lord(w, id), 'You do not speak for either side');
  need(!(war.offer && war.offer.by !== side && w.day <= war.offer.due), 'Answer their offer first');
  const t = {reparations: terms.reparations ?? 0, cede: [...new Set(terms.cede ?? [])], restore: [...new Set(terms.restore ?? [])], prisoners: terms.prisoners !== false}, why = termsBlock(w, war, side, t); need(!why, why);
  war.offer = {by: side, terms: t, day: w.day, due: w.day + 14}; const to = war.rulers[side === 'attacker' ? 'defender' : 'attacker'];
  tell(w, 'terms-offered', id, {war: war.id}, false); notice(w, to, w.actors[id].name + ' offers terms of peace.');
  return war.offer;
}
export function acceptable(w, war) { // what an autonomous ruler makes of the offer before them
  const o = war.offer, me = o.by === 'attacker' ? 'defender' : 'attacker', t = o.terms, s = standing(w, war, me), mine = w.regions[war[me]], weary = Math.min(30, Math.floor((w.day - war.day) / 12));
  const worth = r => w.regions[r].occupation.sovereign === war.rulers[me] ? 60 : -60; // a kingdom of mine, or of theirs
  const cost = Math.round(100 * (t.reparations ?? 0) / Math.max(1000, mine.treasury + 1000)) + t.cede.reduce((n, r) => n + worth(r) * .75, 0) - t.restore.reduce((n, r) => n + worth(r) * .5, 0);
  return cost <= weary - s;
}
export function answerPeace(w, id, warId, accept) {
  const s = wars(w), war = s.records[warId]; need(war?.status === 'active' && war.offer, 'No offer to answer'); need(typeof accept === 'boolean', 'Accept or refuse');
  const side = speaks(w, war, id); need(side && side !== war.offer.by && lord(w, id), 'That offer is not yours to answer'); need(w.day <= war.offer.due, 'That offer has lapsed');
  const o = war.offer; war.offer = null; if (!accept) { tell(w, 'terms-refused', id, {war: war.id}, false); notice(w, war.rulers[o.by], w.actors[id].name + ' refuses your terms.'); return {accepted: false}; }
  const why = termsBlock(w, war, o.by, o.terms); need(!why, why); return settle(w, war, o.by, o.terms);
}
function settle(w, war, by, t) {
  const s = wars(w), other = by === 'attacker' ? 'defender' : 'attacker', n = t.reparations;
  for (const x of t.restore) { const r = w.regions[x], sov = r.occupation.sovereign; if (w.actors[sov]?.alive) { recordDisplacement(w, r, r.owner, sov); r.owner = sov; r.unrest = clamp((r.unrest ?? 0) - 15); } delete r.occupation; }
  for (const x of t.cede) { const r = w.regions[x], sov = r.occupation.sovereign; delete r.occupation; r.unrest = clamp((r.unrest ?? 0) + 5); for (const d of w.displacedDynasties ?? []) if (d.region === x && d.former === sov) d.renounced = true; tell(w, 'kingdom-ceded', r.owner, {region: x, former: sov}); }
  if (n) { const payer = n > 0 ? war[other] : war[by], payee = n > 0 ? war[by] : war[other]; s.debts.push({war: war.id, from: payer, to: payee, left: Math.abs(n), weekly: Math.ceil(Math.abs(n) / WAR.instalments), missed: 0}); }
  if (t.prisoners) freePrisoners(w, war);
  war.status = 'ended'; war.ended = w.day; war.terms = {by, ...t}; w.treaties[key(war.attacker, war.defender)] = 'peace'; s.truces[key(war.attacker, war.defender)] = w.day + WAR.truceDays;
  for (const [a, b] of [[war.attacker, war.defender], [war.defender, war.attacker]]) { delete w.sieges?.[a]; delete s.grievances[a + '>' + b]; }
  if (n > 0 || t.cede.length) grieve(w, war[other], war[by], 30, 'a hard peace');
  tell(w, 'peace-made', war.rulers[by], {war: war.id, from: war.attacker, to: war.defender, reparations: n, ceded: t.cede, restored: t.restore});
  for (const id of Object.values(war.rulers)) notice(w, id, 'Peace is made between ' + w.regions[war.attacker].name + ' and ' + w.regions[war.defender].name + '.');
  return {accepted: true, terms: war.terms};
}
function freePrisoners(w, war) {
  const l = w.warLedger; if (!l) return; const realms = [w.regions[war.attacker].realm, w.regions[war.defender].realm], cross = (x, y) => realms.includes(w.actors[x]?.realm) && realms.includes(w.actors[y]?.realm) && w.actors[x].realm !== w.actors[y].realm;
  for (const [id, c] of Object.entries(l.captives ?? {})) if (!c.political && cross(id, c.captor) && w.actors[id].alive) { rejoin(w.actors[id], c.units ?? {}); delete l.captives[id]; }
  for (const [k, p] of Object.entries(l.prisoners ?? {})) if (cross(p.from, p.captor) && w.actors[p.from]?.alive) { rejoin(w.actors[p.from], p.units); delete l.prisoners[k]; }
}
function debtsWeek(w) {
  const s = wars(w);
  for (const d of s.debts) {
    const a = w.regions[d.from], n = Math.min(d.left, d.weekly, Math.max(0, a.treasury - Math.floor(treasuryReserve(a) / 2)));
    if (n > 0) { transferGold(w, 'region:' + d.from, 'region:' + d.to, n, 'war reparations'); d.left -= n; d.missed = 0; }
    else if (++d.missed === 8) { d.left = 0; betray(w, d.from, d.to, 'defaulted on war reparations'); }
  }
  s.debts = s.debts.filter(d => d.left > 0);
}

// ---- Armies: vassals, supply, attrition ---------------------------------------------------------------------------
// A lord at war calls a sworn vassal. The devoted come freely, the lukewarm for pay, the disaffected not at all.
export function callVassal(w, id, vassal, {pay = false} = {}) {
  const f = w.fealty?.[vassal], v = w.actors[vassal]; need(lord(w, id) && f?.lord === id && v?.alive && v.age >= 18, 'Only your own sworn vassal can be called');
  need(!isPlayer(w, vassal), 'A player\'s character answers a levy for themselves'); need(kingdoms(w).some(r => r.owner === id && activeWars(w, r.id).length) || activeWars(w, seat(w, w.actors[id].realm)?.id).length, 'You are not at war');
  need(v.soldiers > 0, v.name + ' has no soldiers'); need(v.regionId === w.actors[id].regionId && !w.pledges?.[vassal], v.name + ' cannot join you here');
  const price = (f.loyalty ?? 50) >= 70 ? 0 : 2 * v.soldiers; if ((f.loyalty ?? 50) < 40) { f.loyalty = clamp((f.loyalty ?? 50) - 3); tell(w, 'levy-refused', vassal, {lord: id}, false); return {joined: false, why: v.name + ' will not fight for you'}; }
  if (price && !pay) return {joined: false, price, why: v.name + ' asks ' + price + ' gold for their men'};
  if (price) transferGold(w, 'actor:' + id, 'actor:' + vassal, price, 'price of military support');
  const men = v.soldiers; pledge(w, vassal, id); w.pledges[vassal].until = w.day + 60; tell(w, 'levy-answered', vassal, {lord: id, soldiers: men, price}, false); return {joined: true, soldiers: men, price};
}
const liege = (w, a) => w.fealty?.[a.id]?.lord ?? a.id;
function payArmies(w) { // a crown pays the captains it commissioned: from its purse, then from what the treasury can spare
  for (const war of Object.values(wars(w).records)) if (war.status === 'active') for (const [side, id] of Object.entries(war.captains)) {
    const c = w.actors[id], r = w.regions[war[side]], crown = lord(w, w.fealty?.[id]?.lord); if (!c?.alive || !(c.soldiers > 0) || !crown || isPlayer(w, crown.id)) continue;
    let due = Math.max(0, c.soldiers * 10 - (c.gold ?? 0)); const own = Math.min(due, Math.floor((crown.gold ?? 0) / 4)); if (own > 0) { transferGold(w, 'actor:' + crown.id, 'actor:' + id, own, 'army pay'); due -= own; }
    const public_ = r.owner === crown.id ? Math.min(due, Math.max(0, r.treasury - Math.floor(treasuryGoal(r) / 4))) : 0; if (public_ > 0) transferGold(w, 'region:' + r.id, 'actor:' + id, public_, 'army pay');
    war.spent[side] = (war.spent[side] ?? 0) + own + public_; if (public_) (war.public ??= {})[side] = (war.public[side] ?? 0) + public_;
  }
}
function campaignWeek(w) {
  payArmies(w);
  for (const a of Object.values(w.actors)) {
    if (!a.alive || !(a.soldiers > 0)) continue; const home = seat(w, a.realm), theirs = home ? activeWars(w, home.id) : [];
    // Supply: a kingdom at war feeds its armies from its own granary; the road eats some of it, a besieged home sends nothing.
    if (theirs.length && !w.travel?.[a.id] && liege(w, a) === home.owner) {
      const abroad = a.regionId !== home.id, want = Math.ceil(a.soldiers / 10) * 7 + (w.sieges?.[a.regionId]?.id === a.id ? 56 : 0) - (a.food ?? 0), cut = w.sieges?.[home.id] && abroad;
      const n = cut || home.foodSupply < home.foodDemand * 14 ? 0 : Math.max(0, Math.min(want, 400)); if (n) { home.foodSupply -= Math.ceil(n * (abroad ? 1.25 : 1)); a.food = (a.food ?? 0) + n; }
    }
    // Attrition: men who are neither fed nor paid go home. They are not killed: they return to the kingdoms they came from.
    const unfed = !(a.food > 0), unpaid = !(a.gold > 0); if (!(unfed || unpaid) || w.travel?.[a.id] || w.tactical?.active?.[a.id] || Object.values(w.pledges ?? {}).some(p => p.lord === a.id) || characterAbsent(w, a.id)) continue;
    const n = Math.min(a.soldiers, Math.ceil(a.soldiers * WAR.deserters * (unfed && unpaid ? 2 : 1))); normalizeArmy(a); detach(a, n); releaseMobilized(w, a, n); tell(w, 'desertion', a.id, {soldiers: n, unfed, unpaid}, false); notice(w, a.id, n + ' of your men went home ' + (unfed ? 'hungry' : 'unpaid') + '.');
  }
}

// ---- Crowns that act for themselves -------------------------------------------------------------------------------
// Real injuries between neighbours, weekly. They fade; war comes only where they pile up.
function injuries(w, secret) {
  const s = wars(w), all = kingdoms(w);
  // Border quarrels: men of one kingdom drive off another's herds. The food really moves, and the loser remembers. Those who have
  // been wronged raid back more readily, so an unanswered injury can grow into a feud.
  if (w.day % WAR.council === 0) for (const r of all) for (const q of all) if (r !== q && r.neighbors?.includes(q.id) && !['alliance', 'war'].includes(w.treaties?.[key(r.id, q.id)]) && !truceUntil(w, r.id, q.id) &&
    draw(secret, 'border:' + q.id + '>' + r.id, w.day, 'quarrel') < Math.min(WAR.mostQuarrel, WAR.quarrel + (q.unrest ?? 0) / 500 + (grievance(w, q.id, r.id)?.level ?? 0) / WAR.retaliation)) { const n = Math.min(60, Math.floor(r.foodSupply / 50)); r.foodSupply -= n; q.foodSupply += n; grieve(w, r.id, q.id, 25, 'herds driven off across the border'); }
  for (const k of Object.keys(s.grievances)) { const g = s.grievances[k]; g.level -= 1; if (g.level <= 0) delete s.grievances[k]; }
  for (const r of all) {
    for (const q of all) { if (q === r || !r.neighbors?.includes(q.id) || w.treaties?.[key(r.id, q.id)] === 'alliance') continue;
      if ((q.banditStrength ?? 0) >= 40) grieve(w, r.id, q.id, 3, 'outlaws from across the border');
      // trade: a hungry kingdom resents a neighbour that sits on plenty
      if (r.foodSupply < (r.foodDemand || 1) * WAR.hungryDays && q.foodSupply > (q.foodDemand || 1) * WAR.plentyDays) grieve(w, r.id, q.id, 3, 'grain withheld in a hungry year');
      // ambition and rivalry: rulers who distrust each other find fault
      if (w.actors[r.owner] && socialTrust(w.actors[r.owner], q.owner) < WAR.rival) grieve(w, r.id, q.id, 3, 'bad blood between the rulers'); }
    // iron: a kingdom with none resents the neighbour with the most to spare that keeps it
    if ((r.market?.iron ?? 0) < 5) { const rich = all.filter(q => q !== r && r.neighbors?.includes(q.id) && (q.market?.iron ?? 0) > 400).sort((x, y) => y.market.iron - x.market.iron || (x.id < y.id ? -1 : 1))[0]; if (rich) grieve(w, r.id, rich.id, 2, 'iron withheld'); }
    if (r.occupation && lord(w, r.occupation.sovereign)) { const old = seat(w, w.actors[r.occupation.sovereign].realm); const by = homeOf(w, r.owner); if (old && by && old !== by) grieve(w, old.id, by.id, 5, 'a kingdom under occupation'); }
  }
}
export function captainFor(w, r) {
  const mine = Object.values(w.actors).filter(a => a.realm === r.realm && a.regionId === r.id && autonomousLord(w, a) && !(a.soldiers > 0) && (a.health ?? 100) >= 60 && (!w.fealty?.[a.id] || w.fealty[a.id].lord === r.owner) && !w.exploration?.journeys?.[a.id] && !dutyBlock(w, a.id));
  const worth = a => (a.professions?.soldier?.active || a.professions?.swordsman?.active ? 40 : 0) + (a.military?.experience ?? 0) + (a.skill ?? 50) + 5 * (a.rank ?? 0);
  return mine.sort((x, y) => worth(y) - worth(x) || (x.id < y.id ? -1 : 1))[0] ?? null;
}
// Military funds: what the ruler can spare from the household, and the kingdom's money above its reserve. Neither is created.
export function warFunds(w, r, crown) {
  return {own: Math.max(0, (crown.gold ?? 0) - HOUSEHOLD.floor), public: r.owner === crown.id ? Math.max(0, Math.floor(r.treasury - treasuryReserve(r))) : 0};
}
// A crown raises an army it can pay: a captain is sworn, given a war chest from those funds and enlists real men.
function raise(w, r, war, side) {
  const crown = w.actors[r.owner], held = war.captains[side] && w.actors[war.captains[side]]; if (held?.alive && held.soldiers >= 20 && !w.warLedger?.captives?.[held.id]) return held;
  if (w.sieges?.[r.id] && side === 'attacker') return null; const funds = warFunds(w, r, crown), own = Math.floor(funds.own * WAR.share), shared = Math.floor(funds.public * WAR.share), kind = own + shared >= 2400 ? 'spear' : 'levy', cost = kind === 'spear' ? 25 : 10;
  const chest = Math.min(own + shared, WAR.men * (cost + 14)), mine = Math.min(own, chest), public_ = chest - mine;
  const men = Math.min(WAR.men, Math.floor(chest / (cost + 14))); if (men < 20) return null; const c = held?.alive && autonomousLord(w, held) && held.regionId === r.id ? held : captainFor(w, r); if (!c) return null;
  w.fealty ??= {}; if (!w.fealty[c.id]) w.fealty[c.id] = {lord: r.owner, loyalty: 65, lordLoyalty: 60, arrears: 0, tribute: 0, lastDay: w.day, commission: war.id};
  if (mine) transferGold(w, 'actor:' + crown.id, 'actor:' + c.id, mine, 'war chest'); if (public_) transferGold(w, 'region:' + r.id, 'actor:' + c.id, public_, 'war chest');
  try { recruit(w, c.id, kind, men); } catch { if (mine) transferGold(w, 'actor:' + c.id, 'actor:' + crown.id, mine, 'war chest returned'); if (public_) transferGold(w, 'actor:' + c.id, 'region:' + r.id, public_, 'war chest returned'); return null; }
  war.spent[side] = (war.spent[side] ?? 0) + chest; if (public_) (war.public ??= {})[side] = (war.public[side] ?? 0) + public_;
  c.food = (c.food ?? 0); const food = Math.min(Math.floor(r.foodSupply / 10), men * 5); r.foodSupply -= food; c.food += food;
  war.captains[side] = c.id; tell(w, 'army-raised', c.id, {war: war.id, soldiers: men, realm: r.realm}); return c;
}
const fit = (w, r) => r.foodSupply >= (r.foodDemand || 1) * WAR.foodDays && (r.unrest ?? 0) < WAR.unrest && r.treasury >= treasuryGoal(r) / 4;
// The council of a crown no player holds: whether to begin a war, how to wage it, and when to end it.
function council(w, r) {
  const id = r.owner, crown = w.actors[id]; if (!autonomous(w, id) || r.realm !== crown.realm) return;
  const mine = activeWars(w, r.id);
  for (const war of mine) {
    const side = sideOf(war, r.id), other = side === 'attacker' ? 'defender' : 'attacker', foe = w.regions[war[other]]; if (war.rulers[side] !== id) continue;
    if (war.offer && war.offer.by === other) { try { answerPeace(w, id, war.id, acceptable(w, war)); } catch { war.offer = null; } if (war.status !== 'active') continue; }
    const c = raise(w, r, war, side), s = standing(w, war, side), age = w.day - war.day, held = foe.occupation?.war === war.id ? foe : null;
    if (c && !w.travel?.[c.id]) {
      const dest = side === 'attacker' && c.regionId === r.id && !held && c.soldiers >= WAR.march && fit(w, r) && !isPlayerAway(w, war.rulers[other]) ? foe.id : c.regionId !== r.id && (w.sieges?.[r.id] || r.occupation) && side === 'defender' ? r.id : null; if (dest) go(w, c, dest); }
    if (war.offer) continue; // ours stands
    const terms = held ? war.goal === 'cede' ? {cede: [foe.id]} : {restore: [foe.id], reparations: Math.min(1500, Math.max(200, Math.floor(foe.treasury / 2)))}
      : age >= WAR.tired || !c && age >= WAR.council || s <= -40 ? {reparations: s <= -40 ? -Math.min(1000, Math.max(0, Math.floor(r.treasury / 4))) : 0} : null;
    if (terms && !isPlayerAway(w, war.rulers[other])) try { offerPeace(w, id, war.id, terms); } catch {}
  }
  if (mine.length || r.occupation || !fit(w, r) || Object.values(warFunds(w, r, crown)).reduce((a, b) => a + b) < 1500 || Object.values(wars(w).records).some(x => sideOf(x, r.id) && w.day - (x.ended ?? w.day) < WAR.warYear)) return;
  // Begin one: only for a lawful cause, never against a player who is away, against a kingdom that is not clearly stronger, and never breaking a truce.
  const men = realm => Object.values(w.actors).reduce((n, a) => n + (a.alive && a.realm === realm ? a.soldiers ?? 0 : 0), 0), friends = q => kingdoms(w).filter(x => w.treaties?.[key(x.id, q.id)] === 'alliance' && x !== r).length;
  const target = kingdoms(w).filter(q => q.owner !== id && r.neighbors?.includes(q.id) && !isPlayerAway(w, q.owner) && lord(w, q.owner) && !truceUntil(w, r.id, q.id) && w.treaties?.[key(r.id, q.id)] !== 'alliance' && socialTrust(crown, q.owner) < 60 && friends(q) < 2 && men(q.realm) <= WAR.men && causesOf(w, id, q.id).length)
    .sort((x, y) => (grievance(w, r.id, y.id)?.level ?? 0) - (grievance(w, r.id, x.id)?.level ?? 0) || (x.id < y.id ? -1 : 1))[0];
  if (target) declare(w, id, {from: r.id, to: target.id});
}
const isPlayerAway = (w, id) => isPlayer(w, id) && characterAbsent(w, id);
function go(w, c, dest) {
  const plan = marchPlan(w, c.id, dest), home = seat(w, c.realm); if (!plan) return;
  const lack = Math.max(0, plan.food + 60 - (c.food ?? 0)), n = home && (c.regionId === home.id || !activeWars(w, home.id).length) ? Math.min(lack, Math.floor(home.foodSupply / 10)) : 0; // in peace the road home is open to its supplies
  if (n) { home.foodSupply -= n; c.food = (c.food ?? 0) + n; }
  try { march(w, c.id, dest); tell(w, 'army-marched', c.id, {to: dest, soldiers: c.soldiers}, false); } catch {}
}
// Captains whose war is over come home, dismiss their men and hand back what is left of the chest.
function standDown(w) {
  for (const war of Object.values(wars(w).records)) if (war.status === 'ended' && !war.stoodDown) {
    let busy = false;
    for (const [side, id] of Object.entries(war.captains)) { const c = w.actors[id], home = w.regions[war[side]], f = w.fealty?.[id]; if (!c?.alive || f?.commission !== war.id) continue;
      if (c.regionId !== home.id) { busy = true; if (!w.travel?.[id] && !w.warLedger?.captives?.[id]) go(w, c, home.id); if (!w.travel?.[id] && w.day - war.ended > 120) { const n = c.soldiers; if (n) { detach(c, n); releaseMobilized(w, c, n); } delete f.commission; } continue; }
      const n = c.soldiers ?? 0; if (n && !Object.values(w.pledges ?? {}).some(p => p.lord === id)) { normalizeArmy(c); detach(c, n); releaseMobilized(w, c, n); }
      // What is left of the chest goes back: the kingdom's share first, then the ruler's.
      let back = Math.min(Math.floor(Math.max(0, (c.gold ?? 0) - 200)), war.spent[side] ?? 0);
      const kingdom = Math.min(back, war.public?.[side] ?? 0); if (kingdom > 0) { transferGold(w, 'actor:' + id, 'region:' + home.id, kingdom, 'war chest returned'); back -= kingdom; }
      if (back > 0 && lord(w, f.lord)) transferGold(w, 'actor:' + id, 'actor:' + f.lord, back, 'war chest returned'); delete f.commission; }
    if (!busy) war.stoodDown = true;
  }
}
export function realmWarsTick(w, secret = 'realm-wars') {
  for (const x of Object.values(w.realmWars?.records ?? {})) if (x.status === 'active') {
    // Ended elsewhere (a peace agreed at court, a truce, a throne that passed): the record follows.
    if (w.treaties?.[key(x.attacker, x.defender)] !== 'war') { x.status = 'ended'; x.ended = w.day; x.terms = {by: null, reparations: 0, cede: [], restore: []}; wars(w).truces[key(x.attacker, x.defender)] = w.day + WAR.truceDays; tell(w, 'peace-made', x.rulers.attacker, {war: x.id, from: x.attacker, to: x.defender}); continue; }
    if (x.offer && w.day > x.offer.due) x.offer = null;
    for (const side of ['attacker', 'defender']) { const r = w.regions[x[side]]; if (r.occupation) x.rulers[side] = r.occupation.sovereign; else if (r.owner !== x.rulers[side]) { x.rulers[side] = r.owner; x.offer = null; } }
  }
  if (w.day % 7) return; injuries(w, secret); for (const r of kingdoms(w)) occupationWeek(w, r); if (w.realmWars.debts.length) debtsWeek(w); campaignWeek(w); standDown(w);
  // An occupied sovereign still speaks for the war, so a peace can always be made.
  for (const x of Object.values(w.realmWars.records)) if (x.status === 'active' && x.offer) { const to = x.offer.by === 'attacker' ? 'defender' : 'attacker', who = x.rulers[to]; if (autonomous(w, who)) try { answerPeace(w, who, x.id, acceptable(w, x)); } catch { x.offer = null; } }
  if (w.day % WAR.council === 0) for (const r of kingdoms(w)) council(w, r);
  const old = Object.values(w.realmWars.records).filter(x => x.status === 'ended'); if (old.length > 60) for (const x of old.slice(0, old.length - 60)) delete w.realmWars.records[x.id];
}

// ---- What a player may do and see ---------------------------------------------------------------------------------
export function realmWarAction(w, id, b = {}) {
  if (b.action === 'declare') return declare(w, id, {from: b.from ?? homeOf(w, id)?.id, to: b.to, cause: b.cause});
  if (b.action === 'offer') return offerPeace(w, id, b.war, b.terms ?? {});
  if (b.action === 'answer') return answerPeace(w, id, b.war, b.accept);
  if (b.action === 'call') return callVassal(w, id, b.vassal, {pay: b.pay === true});
  if (b.action === 'administer') { const r = w.regions[b.region]; need(lord(w, id) && r?.occupation && r.owner === id, 'You hold no occupied kingdom there'); need(Object.hasOwn(STANCES, b.stance), 'Unknown policy'); r.occupation.stance = b.stance; return {stance: b.stance}; }
  throw Error('Unknown act of war');
}
const named = (w, id) => w.actors[id]?.name ?? 'Nobody';
// Public facts only: who is at war and why, who holds what. Figures of strength, terms and grievances are a party's own business.
export function realmWarView(w, id) {
  const all = Object.values(w.realmWars?.records ?? {}), rules = kingdoms(w).filter(r => r.owner === id), pub = x => ({id: x.id, attacker: x.attacker, defender: x.defender, attackerName: w.regions[x.attacker].name, defenderName: w.regions[x.defender].name, cause: CAUSES[x.cause].label, day: x.day, status: x.status, ended: x.ended ?? null});
  return {wars: all.filter(x => x.status === 'active' || w.day - x.ended <= 90).map(x => { const side = speaks(w, x, id), v = pub(x); if (!side || x.status !== 'active') return v; const foe = side === 'attacker' ? 'defender' : 'attacker';
      return {...v, side, standing: standing(w, x, side), offer: x.offer ? {...x.offer, mine: x.offer.by === side} : null, held: kingdoms(w).filter(r => r.occupation?.war === x.id).map(r => ({region: r.id, name: r.name, mine: r.occupation.sovereign === id})), enemy: named(w, x.rulers[foe])}; }),
    occupied: kingdoms(w).filter(r => r.occupation).map(r => ({region: r.id, name: r.name, holder: named(w, r.owner), sovereign: named(w, r.occupation.sovereign), since: r.occupation.since, ...(r.owner === id ? {mine: true, stance: r.occupation.stance, consent: r.occupation.consent, force: holdingForce(w, r), stances: STANCES} : {})})),
    declare: rules.flatMap(f => kingdoms(w).filter(t => t.owner !== id).map(t => { const why = warBlock(w, id, f.id, t.id); return {from: f.id, to: t.id, name: t.name, available: !why, ...(why ? {why} : {}), causes: causesOf(w, id, t.id).map(c => ({cause: c, label: CAUSES[c].label})), truce: truceUntil(w, f.id, t.id)}; })),
    vassals: Object.entries(w.fealty ?? {}).filter(([v, f]) => f.lord === id && w.actors[v]?.alive && w.actors[v].soldiers > 0).map(([v]) => ({id: v, name: named(w, v), soldiers: w.actors[v].soldiers, here: w.actors[v].regionId === w.actors[id]?.regionId, pledged: !!w.pledges?.[v]}))};
}

// Two ruling houses are joined when anyone of one (the ruler, their spouse, parents or children) is married to anyone of the other.
// The marriage itself is made elsewhere, with both people's consent; this only gives it weight. Protected heirs never count, so
// nothing concealed can be learned from how a kingdom behaves.
export function kinTie(w, a, b) {
  const hidden = new Set(Object.values(w.protectedHeirs ?? {}).filter(h => ['protected', 'orphaned'].includes(h.status)).map(h => h.heir));
  const house = region => {
    const id = w.regions[region]?.owner, x = w.actors[id]; if (!x) return new Set();
    return new Set([id, x.spouse, ...(x.parentIds ?? []), ...Object.values(w.actors).filter(c => c.parentIds?.includes(id)).map(c => c.id)].filter(p => p && w.actors[p]?.alive && !hidden.has(p)));
  };
  const ours = house(a), theirs = house(b);
  return [...ours].some(p => theirs.has(w.actors[p].spouse));
}
