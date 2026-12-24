// Tactical field battle view (Phaser 4, via game-engine.js). The server is the authority: this screen draws
// the battle state the server reports for the player's own side (fog applied), lets the player deploy and
// give orders, and sends them; the server validates and resolves every turn with its own seeded dice.
// Desktop: field beside an orders panel. Phone: field above a scrolling orders panel.
import {h, sheet, choiceCards, chip, consequence, stateBox, askConfirm, ensureStyles} from './ui-kit.js';
import {createGame, cameraRig} from './game-engine.js?v=11';
import {FIG, initFigureArt, drawFigureArt, bakeFigureStrip, approvedPortrait, drawMarkerChip} from './figure-art.js?v=3'; // lane #54: no stick figures (flag-gated)

const T = 48; // world pixels per battlefield cell
const GROUND = {plain: 0x8f9a5a, hill: 0xa39a66, woods: 0x4d6b3a, rough: 0x8d8466, river: 0x4d7f99, ford: 0x7fa3ad, marsh: 0x6f7d55, water: 0x3e6f8f, bridge: 0x4d7f99, wall: 0x8f8a80, tower: 0x7c776e, gate: 0x8f8a80, breach: 0x8d8466};
const POSTURES = [['auto', 'As the battle goes'], ['hold', 'Hold'], ['defend', 'Defend post'], ['advance', 'Advance'], ['skirmish', 'Skirmish']];
const TIER = {poor: 'poorly kitted', motley: 'motley kit', standard: 'standard kit', good: 'well kitted', fine: 'finely armoured'};
// Body colours by kit tier: what the men wear under or over their lord's livery.
const TIER_BODY = {poor: 0x7a5a3a, motley: 0x8a6d4a, standard: null, good: 0x9aa0a8, fine: 0xc4c8d0};
const TYPE_LABEL = {levy: 'Levies', infantry: 'Foot', spearmen: 'Spears', archers: 'Archers', cavalry: 'Knights', lightCavalry: 'Light horse', crossbow: 'Crossbows', guard: 'Guard', engineer: 'Engineers'};
const FORM_LABEL = {line: 'Line', shieldwall: 'Shield wall', wedge: 'Wedge', loose: 'Loose order'};
const RANK_MARKS = {unproven: 0, distinguished: 1, renowned: 2, heroic: 3, legendary: 4};
let dollP = null; const doll = () => dollP ??= import('/paperdoll.js?v=4');
const ropes = new Set();
const hex = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? parseInt(c.slice(1), 16) : null;
const shade = (c, f) => { const ch = s => Math.max(0, Math.min(255, Math.round(((c >> s) & 255) * (1 + f)))); return (ch(16) << 16) | (ch(8) << 8) | ch(0); };
const noise = (x, y, k = 0) => { let n = Math.imul(x * 374761393 + y * 668265263 + k * 982451653, 1274126177); n ^= n >>> 13; return ((n >>> 0) % 1000) / 1000; };

// ---- Siege slice presentation helpers (lane #11). Pure functions over the server's view: no rules here. ----
// Figures drawn per formation: a representative sample, never more soldiers than the formation really has.
export const MAX_FIGURES = 18;
export const figureCount = count => Math.max(1, Math.min(MAX_FIGURES, count, Math.max(3, Math.ceil(count / 6))));
// Arms on a battlefield banner: the house's own arms (appearance.js heraldryOf), but the slice shows no crosses
// unless they are Halvar's (canon). A cross or saltire division is drawn as a plain field; nothing is stored.
export function bannerArms(arms, name = '') {
  if (!arms) return arms;
  const halvar = arms.house === 'skold' || /\bHalvar\b/.test(String(name));
  if (halvar || !/cross|saltire/.test(arms.division ?? '')) return arms;
  return {...arms, division: 'plain', crossOmitted: true};
}
const WALLISH = new Set(['wall', 'tower']);
// Where the assault stands: gate health, the ram's distance to the gate, ladders and who is on the wall, supply.
export function siegeProgress(view) {
  const g = view?.siege; if (!g) return null;
  const mine = view.units.filter(u => u.side === view.side && !u.offField && !u.withdrawn && u.count > 0);
  const at = u => view.terrain[u.y * view.width + u.x];
  const rams = mine.filter(u => u.type === 'engineer' && !u.routed).sort((a, b) => b.count - a.count);
  const ram = rams[0] ?? null, d = ram ? Math.abs(ram.x - g.gate.x) + Math.abs(ram.y - g.gate.y) : null;
  return {gate: {hp: g.gate.hp, max: g.gate.max, breached: g.breached, x: g.gate.x, y: g.gate.y},
    ram: ram ? {id: ram.id, name: ram.name, count: ram.count, distance: d, atGate: d === 1 && ram.x < g.gate.x, canRam: !!ram.assault} : null,
    ladders: {available: !!g.ladders, onWall: mine.filter(u => WALLISH.has(at(u))).map(u => u.name), inside: mine.filter(u => u.x > g.gate.x).map(u => u.name)},
    supply: view.supply ?? null, attacker: !!g.attacker};
}
const ORDER_WORDS = {move: 'march', attack: 'attack', charge: 'charge', assault: 'ram the gate', brace: 'brace', rest: 'rest', hold: 'hold', form: 'change formation', reform: 'face about', rally: 'rally', withdraw: 'withdraw', commit: 'enter from reserve'};
export const orderWords = o => ORDER_WORDS[o?.kind] ?? o?.kind ?? 'order';
// What became of each order the player gave, read from the server's resolved turn (its log and the new view):
// done (carried out), refused (the field would not allow it) or ongoing (the formation is still on its way).
export function orderOutcomes(orders, before, after) {
  const turn = after?.log?.find(l => l.turn === before?.turn), events = turn?.events ?? [];
  return orders.map(o => {
    const u0 = before.units.find(u => u.id === o.unit), u1 = after.units.find(u => u.id === o.unit), name = u1?.name ?? u0?.name ?? o.unit;
    const said = events.filter(e => e.startsWith(name));
    if (o.kind === 'assault') {
      if (said.some(e => /could not reach the gate/.test(e))) return {unit: o.unit, name, status: 'refused', text: name + ' could not reach the gate'};
      const g0 = before.siege?.gate?.hp, g1 = after.siege?.gate?.hp;
      return {unit: o.unit, name, status: 'done', text: name + ' rammed the gate' + (Number.isFinite(g0) && Number.isFinite(g1) ? ': gate ' + g0 + ' → ' + g1 : '')};
    }
    if (o.kind === 'move' || o.kind === 'charge') {
      if (!u1 || u1.withdrawn || u1.count <= 0) return {unit: o.unit, name, status: 'done', text: name + ' left the field'};
      if (u1.x === o.x && u1.y === o.y) { const wall = WALLISH.has(after.terrain[o.y * after.width + o.x]) && !WALLISH.has(before.terrain[u0.y * before.width + u0.x]);
        return {unit: o.unit, name, status: 'done', text: name + (wall ? ' went up the ladders onto the wall' : ' reached the ground ordered')}; }
      return {unit: o.unit, name, status: 'refused', text: name + ' could not take that ground (' + (events.find(e => /Contested ground|took the contested/.test(e)) ? 'contested' : 'blocked') + ')'};
    }
    if (o.kind === 'withdraw') return {unit: o.unit, name, status: 'done', text: name + ' withdrew from the field'};
    if (o.kind === 'attack' && said.some(e => /lost its target/.test(e))) return {unit: o.unit, name, status: 'refused', text: name + ' lost its target'};
    return {unit: o.unit, name, status: 'done', text: name + ': ' + orderWords(o) + ' carried out'};
  });
}
// The part of the field where the action is: the ram and the gate, else your engaged formations, as a cell box.
export function actionFrame(view) {
  const p = siegeProgress(view), pts = [];
  if (p) { pts.push([p.gate.x, p.gate.y]); if (p.ram) pts.push(...view.units.filter(u => u.id === p.ram.id).map(u => [u.x, u.y])); }
  const mine = view.units.filter(u => u.side === view.side && !u.offField && !u.withdrawn && u.count > 0);
  if (!pts.length) pts.push(...mine.map(u => [u.x, u.y]));
  if (p) pts.push(...mine.filter(u => u.x >= p.gate.x - 2).map(u => [u.x, u.y]));
  if (!pts.length) return {x0: 0, y0: 0, x1: view.width - 1, y1: view.height - 1};
  const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]), pad = 3;
  return {x0: Math.max(0, Math.min(...xs) - pad), y0: Math.max(0, Math.min(...ys) - pad), x1: Math.min(view.width - 1, Math.max(...xs) + pad), y1: Math.min(view.height - 1, Math.max(...ys) + pad)};
}

export async function openFieldBattle({api, done} = {}) {
  const call = api ?? window.api; ensureStyles(); styles();
  const box = sheet({title: 'Field battle', kicker: 'Army orders', body: stateBox('loading', 'Scouting the field…'), actions: [{label: 'Close', close: true}]});
  let o; try { o = await call('/tactical'); } catch (e) { box.setBody(stateBox('error', e.message, () => openFieldBattle({api, done}))); return; }
  if (o.inBattle) { box.close(); return battlefield({call, done}); }
  const notes = ['You command ' + o.soldiers + ' soldiers. A field battle is fought today, on the ground where the armies stand; it takes one of the day\'s activities and does not advance the clock.'];
  for (const c of o.companies?.standing ?? []) notes.push((c.name ?? 'Your ' + c.kind.replace(/[A-Z]/g, x => ' ' + x.toLowerCase()) + ' company, not yet named') + ': ' + c.men + ' men, ' + c.veterans + ' of them veterans; cohesion ' + c.cohesion + ' of 100. Last fought: ' + c.honours[0].title + ' (' + c.honours[0].result + ').');
  for (const c of (o.companies?.fallen ?? []).slice(0, 2)) notes.push(c.name + ' were destroyed at the ' + c.last + ', after ' + c.fought + (c.fought === 1 ? ' battle.' : ' battles.'));
  if (o.record) notes.push('Your record: ' + o.record.rank + (o.record.honors.length ? ' (' + o.record.honors.join(', ') + ')' : '') + '.');
  const again = () => openFieldBattle({api, done});
  const extras = [siegeCard(o, call, box, done), standingEditor(o, call, again), prisonerList(o, call, again), recentList(o)];
  if (!o.enemies.length) { box.setBody([consequence({notes, why: o.siege ? null : 'No hostile army stands in this kingdom.'}), ...extras]); return; }
  const cards = choiceCards(o.enemies.map(e => ({id: e.id, title: e.name, text: e.realm + ' · ' + e.strength + ' soldiers', ok: !e.why, why: e.why, chips: [chip('soldiers', e.strength, 'reported')]})));
  const any = o.enemies.some(e => !e.why);
  box.setBody([consequence({notes, why: any ? null : o.enemies[0].why}), cards.root, ...extras]);
  box.setActions([{label: 'Cancel', close: true}, {label: 'Give battle', primary: true, disabled: !any, run: async () => {
    const id = cards.value(); const e = o.enemies.find(x => x.id === id);
    if (!(await askConfirm('Attack ' + e.name + '? Your army and any sworn allies nearby will be committed until the battle ends.', {title: 'Give battle', confirmLabel: 'Attack'}))) return;
    await call('/tactical/engage', {defender: id}); box.close(); battlefield({call, done});
  }}]);
}
// The house's storied arms: what is recorded of each (verified), and apart from it, what is only said.
export async function openHeirlooms({api} = {}) {
  const call = api ?? window.api; ensureStyles(); styles();
  const box = sheet({title: 'Heirlooms and storied arms', kicker: 'House', body: stateBox('loading', 'Opening the chest…'), actions: [{label: 'Close', close: true}], wide: true});
  let house, roll; try { [house, roll] = await Promise.all([call('/heirlooms?view=house'), call('/heirlooms?view=roll')]); } catch (e) { box.setBody(stateBox('error', e.message)); return; }
  const ev = e => [e.day !== null ? 'Day ' + e.day : null, e.event, e.owner ? '(' + e.owner + ')' : null, e.outcome, e.deed, e.opponent ? 'against ' + e.opponent : null].filter(Boolean).join(' ');
  const card = i => h('div', {class: 'tbUnit'}, h('div', {class: 'tbUnitHead'}, h('b', {text: '\u2726 ' + i.name}), h('span', {text: i.fame.tier})),
    h('p', {class: 'tbSmall', text: ['Held by ' + i.holder, i.creator ? 'made by ' + i.creator : null, i.battles.length + ' battle(s)', i.confirmedPersonalKills ? i.confirmedPersonalKills + ' confirmed in single combat' : null, i.repairs ? i.repairs + ' repair(s)' : null, 'condition ' + i.durability].filter(Boolean).join(' · ')}),
    i.epithet ? h('p', {class: 'tbHonor', text: i.epithet}) : null,
    i.record ? h('p', {class: 'tbSmall', text: 'Documented record: ' + [i.record.battles + ' battle(s), ' + i.record.victories + ' won, ' + i.record.defeats + ' lost', i.record.bestedInSingleCombat ? i.record.bestedInSingleCombat + ' single combat(s) won' : null, i.record.lostSingleCombats ? i.record.lostSingleCombats + ' lost' : null, i.record.generations ? 'inherited ' + i.record.generations + ' time(s)' : null].filter(Boolean).join(' · ') +
      (i.record.wielders.length ? '. Borne by ' + i.record.wielders.map(x => x.name + ' (' + x.battles + ')').join(', ') : '') + (i.record.line.length ? '. Keepers: ' + i.record.line.map(l => l.owner + ' (' + l.event + ')').join(' → ') : '')}) : null,
    h('p', {class: 'tbSmall', text: 'Recorded: ' + i.verified.slice(-6).map(ev).join('; ')}),
    i.said.length ? h('p', {class: 'tbHonor', text: 'Said of it (unverified): ' + i.said.map(l => l.claim).join(' ')}) : null);
  box.setBody([consequence({notes: ['Fame comes only from what is recorded: inheritance, battles, deeds and single combat. It cannot be bought.']}),
    ...(house.house.length ? house.house.map(card) : [h('p', {class: 'tbSmall', text: 'Your family holds no storied arms yet.'})]),
    roll.roll.length ? h('div', {class: 'tbRecent'}, h('h4', {text: 'The Grand Library\'s armoury roll'}), ...roll.roll.slice(0, 12).map(r => h('p', {text: r.name + ' \u2014 ' + r.holder + ' (' + r.fame.tier + ', ' + r.battles + ' battles)'}))) : null]);
}
function prisonerList(o, call, reopen) {
  if (!o.prisoners?.length) return null;
  return h('div', {class: 'tbRecent'}, h('h4', {text: 'Prisoners of war'}), ...o.prisoners.map(p => h('p', {}, p.yours ? p.count + ' soldiers of ' + p.from + ' in your keeping (day ' + p.day + ') ' : p.count + ' of your soldiers held by ' + p.captor + ' ',
    ...(p.yours ? [h('button', {type: 'button', class: 'ioBtn', text: 'Free them', onclick: async () => { await call('/tactical', {action: 'release', prisoners: p.key}); reopen(); }}),
      p.offer ? h('button', {type: 'button', class: 'ioBtn primary', text: 'Accept ' + p.offer.price + ' gold ransom', onclick: async () => { await call('/tactical', {action: 'ransom-accept', prisoners: p.key}); reopen(); }}) : null,
      ...o.prisoners.filter(q => !q.yours && q.captor === p.from).map(q => h('button', {type: 'button', class: 'ioBtn', text: 'Exchange for your ' + q.count, onclick: async () => { await call('/tactical', {action: 'exchange-offer', prisoners: p.key, for: q.key}); reopen(); }}))]
      : [h('button', {type: 'button', class: 'ioBtn', text: 'Ransom for ' + p.ransom + ' gold', onclick: async ev => { try { await call('/tactical', {action: 'ransom-offer', prisoners: p.key}); reopen(); } catch (e) { ev.target.textContent = e.message; ev.target.disabled = true; } }}),
        p.exchangeFor ? h('button', {type: 'button', class: 'ioBtn primary', text: 'Agree the exchange', onclick: async () => { await call('/tactical', {action: 'exchange-accept', prisoners: p.key}); reopen(); }}) : null]))));
}
function recentList(o) {
  const service = o.record?.battles ?? [];
  if (!o.recent?.length && !service.length) return null;
  return h('div', {class: 'tbRecent'}, h('h4', {text: 'Recent battles'}), ...(o.recent ?? []).map(r => h('p', {}, h('b', {text: r.title + ' (day ' + r.day + '): '}), r.summary)),
    service.length ? h('p', {class: 'tbSmall', text: 'Your service: ' + service.map(b => b.title + ' (' + b.outcome + (b.fate ? ', ' + b.fate : '') + ')').join(' · ')}) : null);
}
// A town the player is besieging can be stormed on the tactical wall (one of the day's activities).
function siegeCard(o, call, box, done) {
  const g = o.siege; if (!g) return null;
  return h('div', {class: 'tbUnit'}, h('div', {class: 'tbUnitHead'}, h('b', {text: 'Siege of ' + g.name}), h('span', {text: 'siege works ' + Math.min(100, Math.round(100 * g.progress / Math.max(1, g.fortification))) + '%'})),
    h('p', {class: 'tbSmall', text: ['Garrison: ' + g.garrison, 'gate ' + g.gate, g.ladders ? 'your engineers carry ladders' : 'no ladders (bring engineers)', g.assaults ? g.assaults + ' assault(s) beaten off' : null].filter(Boolean).join(' · ')}),
    h('p', {class: 'tbSmall', text: 'A storm is decided on the wall: rams at the gate, ladders where the wall is thin. Not inside by dusk, it has failed. The longer the siege, the weaker the gate and the hungrier the garrison.'}),
    h('div', {class: 'tbActs'}, h('button', {type: 'button', class: 'ioBtn primary', disabled: g.why ? true : null, title: g.why ?? null, text: g.why ? g.why : 'Storm the walls', onclick: async () => {
      if (!(await askConfirm('Storm the walls of ' + g.name + '? Your army will be committed until the assault ends.', {title: 'Storm the walls', confirmLabel: 'Storm'}))) return;
      await call('/tactical', {action: 'storm'}); box.close(); battlefield({call, done}); }})));
}
// The orders your officers follow when you give them none (and that your host fights by if you are attacked).
function standingEditor(o, call, reopen) {
  const st = o.standing ?? {posture: 'auto', withdrawAt: null, pursue: true};
  const set = async patch => { await call('/tactical', {action: 'standing-defaults', standing: {...st, ...patch}}); reopen(); };
  return h('div', {class: 'tbRecent'}, h('h4', {text: 'Standing orders'}), h('p', {class: 'tbSmall', text: 'Your officers follow these whenever you give a formation no order, and your host fights by them if it is attacked while you are away.'}),
    h('div', {class: 'tbActs'}, ...POSTURES.map(([k, l]) => h('button', {type: 'button', class: 'ioBtn' + (st.posture === k ? ' tbOn' : ''), text: l, onclick: () => set({posture: k})}))),
    h('div', {class: 'tbActs'}, ...[[null, 'Never withdraw'], [30, 'Withdraw at 30% lost'], [50, 'at 50%'], [70, 'at 70%']].map(([v, l]) => h('button', {type: 'button', class: 'ioBtn' + (st.withdrawAt === v ? ' tbOn' : ''), text: l, onclick: () => set({withdrawAt: v})})),
      h('button', {type: 'button', class: 'ioBtn' + (st.pursue ? ' tbOn' : ''), text: st.pursue ? 'Pursue the beaten: yes' : 'Pursue the beaten: no', onclick: () => set({pursue: !st.pursue})})));
}

async function battlefield({call, done}) {
  await initFigureArt().catch(() => {}); // lane #54: FIG.on only when IRON_OATH_NO_STICK_FIGURES=1
  const root = h('div', {class: 'tbRoot', role: 'dialog', 'aria-label': 'Field battle'});
  const stage = h('div', {class: 'tbStage', tabindex: '0'}), panel = h('div', {class: 'tbPanel'});
  root.append(stage, panel); document.body.append(root);
  let view = null, game = null, scene = null, selected = null, mode = null, chargeAt = null, busy = false, rig = null, follow = true, feedback = [], outcomeNote = null;
  // Accessible feedback: every accepted, refused and ongoing order is announced here (polite live region).
  const live = h('div', {class: 'tbLive', role: 'status', 'aria-live': 'polite'}); root.append(live);
  const announce = t => { live.textContent = ''; setTimeout(() => { live.textContent = t; }, 30); };
  const orders = new Map(), placements = new Map();
  const layers = {}, lastPos = new Map(), figures = new Map(), bumps = new Set(); let groundKey = null, groundSerial = 0; let flashText = '', terrainSig = '', lastLogTurn = 0;
  const close = async () => { game?.destroy(true); root.remove(); await done?.(); };
  const refresh = async () => { const o = await call('/tactical'); view = o.battle ?? (o.last && view ? {...o.last.view, result: o.last.result} : null); return o; };
  await refresh();
  if (!view) { root.remove(); return; }
  const sceneConfig = {key: 'field', create() { scene = this; globalThis.__ioBattleScene = this; build(); }};
  try { game = await createGame(stage, [sceneConfig], {background: '#53603a'}); } catch (e) { panel.replaceChildren(stateBox('error', e.message)); return; }

  function myUnit(id) { return view.units.find(u => u.id === id && u.side === view.side); }
  function colours(side) {
    const c = view.units.find(u => u.side === side && u.commander?.heraldry)?.commander.heraldry;
    return {field: hex(c?.colours?.field) ?? (side === view.side ? 0x2b4f8c : 0x8c2b2b), other: hex(c?.colours?.other) ?? 0xd4a93a, division: c?.division ?? 'plain'};
  }
  function build() {
    const W = view.width * T, H = view.height * T;
    layers.ground = scene.add.graphics(); layers.zone = scene.add.graphics(); layers.marks = scene.add.graphics(); layers.orders = scene.add.graphics();
    layers.units = scene.add.container(0, 0); layers.labels = scene.add.container(0, 0);
    drawGround(); prepareFigures(); rig = cameraRig(scene, stage, {width: W, height: H, minZoom: .35, maxZoom: 2.5});
    rig.cam.setZoom(Math.min(stage.clientWidth / W, stage.clientHeight / H) * .98); rig.cam.centerOn(W / 2, H / 2);
    if (view.siege && view.status === 'active') frame(0);
    scene.input.on('pointerup', p => { if (rig.dragging) return; const wp = rig.cam.getWorldPoint(p.x, p.y); tap(Math.floor(wp.x / T), Math.floor(wp.y / T)); });
    if (['rain', 'snow'].includes(view.weather)) import('./game-engine.js?v=11').then(m => m.weather(scene, view.weather));
    if (view.weather === 'fog') scene.add.rectangle(W / 2, H / 2, W * 3, H * 3, 0xd8d8cc, .22).setDepth(9000);
    scene.events.on('update', time => { for (const r of ropes) { if (!r.active) { ropes.delete(r); continue; } const base = r.getData('base'); r.points.forEach((p, i) => { const f = i / (r.points.length - 1); p.x = base[i].x; p.y = Math.sin(time / 210 + i * .9) * 9 * f; }); r.setDirty(); } });
    lastLogTurn = view.log?.at(-1)?.turn ?? 0;
    render();
  }
  // Light with what Phaser already has (no new renderer or assets): a low sun from the west, deeper shade at the
  // field's edges and, at a siege, a haze over the town behind the wall. Drawn into the ground and baked with it.
  function drawLight(g, W, H) {
    for (let i = 0; i < 6; i++) { const a = .05 * (6 - i) / 6, d = i * 10; g.fillStyle(0x0e0b08, a).fillRect(0, d, W, 10).fillRect(0, H - d - 10, W, 10).fillRect(d, 0, 10, H).fillRect(W - d - 10, 0, 10, H); }
    g.fillStyle(0xffd9a0, .05).fillRect(0, 0, W / 2, H);
    if (view.siege) { const x = (view.siege.wallX + 1) * T; for (let i = 0; i < 4; i++) g.fillStyle(0xd8d4c8, .05 + i * .02).fillRect(x + i * T, 0, W - x - i * T, H); }
  }
  function drawGround() {
    const g = layers.ground; g.clear();
    for (let y = 0; y < view.height; y++) for (let x = 0; x < view.width; x++) {
      const t = view.terrain[y * view.width + x], base = GROUND[t] ?? GROUND.plain, n = noise(x, y);
      g.fillStyle(shade(base, (n - .5) * .12), 1).fillRect(x * T, y * T, T, T);
      const cx = x * T, cy = y * T;
      if (t === 'plain' || t === 'hill') for (let k = 0; k < 5; k++) { g.fillStyle(0x6f7a3e, .35).fillRect(cx + noise(x, y, k) * T, cy + noise(x, y, k + 9) * T, 2, 4); }
      if (t === 'hill') { g.lineStyle(2, 0xc9bd86, .55).strokeEllipse(cx + T / 2, cy + T / 2 + 4, T * .9, T * .55); g.lineStyle(2, 0x7d744b, .45).strokeEllipse(cx + T / 2, cy + T / 2 + 6, T * .6, T * .32); }
      if (t === 'woods') for (let k = 0; k < 4; k++) { const tx = cx + 8 + noise(x, y, k) * (T - 16), ty = cy + 8 + noise(x, y, k + 3) * (T - 16); g.fillStyle(0x2e2a1c, .35).fillEllipse(tx + 3, ty + 8, 16, 7); g.fillStyle(0x3d5a2c, 1).fillCircle(tx, ty, 9); g.fillStyle(0x5d7d3f, 1).fillCircle(tx - 3, ty - 3, 5); }
      if (t === 'rough') for (let k = 0; k < 4; k++) g.fillStyle(0xb9ae94, .9).fillCircle(cx + 6 + noise(x, y, k) * (T - 12), cy + 6 + noise(x, y, k + 5) * (T - 12), 2 + noise(x, y, k + 7) * 3);
      if (t === 'river' || t === 'water') { g.lineStyle(1.5, 0xbfe0ee, .5); for (let k = 0; k < 3; k++) { const yy = cy + 10 + k * 13; g.beginPath(); g.moveTo(cx + 4, yy); g.lineTo(cx + T / 2, yy - 3); g.lineTo(cx + T - 4, yy); g.strokePath(); } }
      if (t === 'ford') for (let k = 0; k < 6; k++) g.fillStyle(0xd8d0b8, .9).fillCircle(cx + 6 + (k % 3) * 16, cy + 12 + Math.floor(k / 3) * 22, 4);
      if (t === 'marsh') for (let k = 0; k < 6; k++) { const rx = cx + 5 + noise(x, y, k) * (T - 10), ry = cy + 8 + noise(x, y, k + 2) * (T - 14); g.lineStyle(1.5, 0x3f4a26, .9).lineBetween(rx, ry, rx + 1, ry - 8); }
      // The bridge: a timber deck on piles; the only dry crossing.
      if (t === 'bridge') { g.fillStyle(0x6b4a2e, 1).fillRect(cx, cy + 6, T, T - 12); for (let k = 0; k < 6; k++) g.lineStyle(1, 0x3e2a18, .8).lineBetween(cx + k * 8 + 2, cy + 6, cx + k * 8 + 2, cy + T - 6); g.fillStyle(0x3e2a18, 1).fillRect(cx, cy + 4, T, 3).fillRect(cx, cy + T - 7, T, 3); }
      if (t === 'ford') { g.lineStyle(2, 0xf0e2b8, .55).strokeRect(cx + 2, cy + 2, T - 4, T - 4); }
      // Walls, towers and the gate: dressed stone with a crenellated walk on the town side.
      if (t === 'wall' || t === 'tower' || t === 'gate') {
        g.fillStyle(t === 'tower' ? 0x6e695f : 0x857f74, 1).fillRect(cx + 4, cy, T - 8, T);
        for (let k = 0; k < 6; k++) g.lineStyle(1, 0x55504a, .7).lineBetween(cx + 4, cy + k * 8, cx + T - 4, cy + k * 8);
        for (let k = 0; k < 4; k++) g.fillStyle(0x5d584f, 1).fillRect(cx + T - 10, cy + k * 12 + 2, 6, 7);
        if (t === 'tower') { g.fillStyle(0x5d584f, 1).fillCircle(cx + T / 2, cy + T / 2, T / 2 - 3); g.fillStyle(0x857f74, 1).fillCircle(cx + T / 2, cy + T / 2, T / 2 - 8); g.fillStyle(0x3a352e, 1).fillRect(cx + T / 2 - 2, cy + 6, 4, 9); }
        if (t === 'gate') { g.fillStyle(0x6b4a2e, 1).fillRect(cx + 8, cy + 6, T - 16, T - 12); for (let k = 0; k < 3; k++) g.fillStyle(0x2e2a24, 1).fillRect(cx + 8, cy + 12 + k * 11, T - 16, 2); g.lineStyle(1.5, 0x2e2a24, 1).lineBetween(cx + T / 2, cy + 6, cx + T / 2, cy + T - 6); }
      }
      if (t === 'breach') { g.fillStyle(0x857f74, 1).fillRect(cx + 4, cy, T - 8, 8).fillRect(cx + 4, cy + T - 8, T - 8, 8); for (let k = 0; k < 9; k++) g.fillStyle(k % 2 ? 0x6b665d : 0x9a948a, 1).fillCircle(cx + 8 + noise(x, y, k) * (T - 16), cy + 10 + noise(x, y, k + 4) * (T - 20), 2 + noise(x, y, k + 8) * 4); g.fillStyle(0x4a321e, 1).fillRect(cx + 10, cy + T / 2, 14, 3); }
    }
    terrainSig = view.terrain.join();
    g.lineStyle(1, 0x2b2a1c, .08); for (let x = 0; x <= view.width; x++) g.lineBetween(x * T, 0, x * T, view.height * T); for (let y = 0; y <= view.height; y++) g.lineBetween(0, y * T, view.width * T, y * T);
    drawLight(g, view.width * T, view.height * T);
    bakeGround();
  }
  // Performance (lane #11 perf pass): a Graphics object replays every shape every frame. The ground, its light and
  // haze never change between turns, so they are baked once into a texture and drawn as one image; rebaked only
  // when the terrain changes (a breach). If baking is unavailable the Graphics simply stays as it was.
  function bakeGround() {
    const g = layers.ground, W = view.width * T, H = view.height * T, key = 'tbGround:' + (++groundSerial);
    try {
      g.generateTexture(key, W, H); if (!scene.textures.exists(key)) throw Error('no texture');
      layers.groundImg?.destroy(); layers.groundImg = scene.add.image(0, 0, key).setOrigin(0, 0).setDepth(-10);
      if (groundKey) scene.textures.remove(groundKey); groundKey = key; g.clear(); g.setVisible(false);
    } catch (e) { g.setVisible(true); console.warn('ground bake unavailable', e.message); }
  }
  // A formation is a block of small soldiers in ranks; its shape shows the battle formation. Each troop kind has
  // its own silhouette (levy pitchforks, sword-and-shield foot, long spears, bows, crossbows, knights in barding,
  // light horse, the household guard's halberds, engineers with their ram), worn in the colours of the lord who
  // brought them and as well kitted as that lord's men are; veterans carry a chevron.
  function drawUnit(u) {
    const c = scene.add.container(u.x * T + T / 2, u.y * T + T / 2), col = colours(u.side), g = scene.add.graphics(); c.add(g);
    const kc = u.kit?.colours, livery = hex(kc?.field) ?? col.field, trim = hex(kc?.other) ?? col.other, tier = u.kit?.tier ?? (u.type === 'levy' ? 'poor' : 'standard');
    const body = TIER_BODY[tier] ?? livery, n = figureCount(u.count), mounted = ['cavalry', 'lightCavalry'].includes(u.type);
    const [fx, fy] = u.facing ?? [1, 0];
    const slots = [];
    if (u.formation === 'wedge') { let r = 0, k = 0; while (k < n) { for (let i = 0; i <= r && k < n; i++, k++) slots.push([-r * 6 + 10, (i - r / 2) * 7]); r++; } }
    else { const cols = u.formation === 'shieldwall' ? 9 : u.formation === 'loose' ? 4 : mounted ? 4 : 6, gap = u.formation === 'loose' ? 9 : u.formation === 'shieldwall' ? 4.5 : mounted ? 8.5 : 6.5; for (let k = 0; k < n; k++) slots.push([-(Math.floor(k / cols)) * (mounted ? 10 : 8) + 6, ((k % cols) - (cols - 1) / 2) * gap]); }
    // Grounded shadow: one soft pool under the whole formation (per-figure shadows cost too much per frame).
    g.fillStyle(0x14100b, .26).fillEllipse(2, 7, T - 8, T * .6);
    for (const [i, [a, b]] of slots.entries()) {
      const px = fx ? a * fx : b, py = fx ? b : a * fy, dx = fx || 0, dy = fy || 0, hue = tier === 'motley' ? [0x8a6d4a, 0x6b5a3a, livery][i % 3] : body;
      if (FIG.on) { // lane #54: a shield chip in the lord's livery, not a little person
        g.fillStyle(livery, 1).fillRect(px - 2.5, py - 4, 5, 4).fillTriangle(px - 2.5, py, px + 2.5, py, px, py + 3.5); g.fillStyle(trim, 1).fillRect(px - 2.5, py - 4, 5, 1.2); g.lineStyle(.6, 0x1a140e, .9).strokeRect(px - 2.5, py - 4, 5, 4); continue; }
      if (mounted) {
        const knight = u.type === 'cavalry';
        g.fillStyle(knight ? 0x4a3524 : 0x7a5a3a, 1).fillEllipse(px, py + 2, knight ? 11 : 9, knight ? 6 : 5);
        if (knight) { g.fillStyle(livery, 1).fillRect(px - 5, py + 1, 10, 3); g.fillStyle(trim, 1).fillRect(px - 5, py + 4, 10, 1); }
        g.fillStyle(knight ? 0xc4c8d0 : body, 1).fillRect(px - 2, py - 5, 4, 5); g.fillStyle(knight ? 0x9aa0a8 : 0xe0c4a0, 1).fillCircle(px, py - 6.5, 1.9);
        if (knight) g.lineStyle(1.2, 0xd8c8a0, 1).lineBetween(px + 2, py - 3, px + 2 + dx * 9 - dy * 2, py - 3 + dy * 9 - 3);
        else g.lineStyle(1, 0x8a6d4a, 1).lineBetween(px + 2, py - 2, px + 2 + dx * 5, py - 6 + dy * 5);
        continue;
      }
      g.fillStyle(hue, 1).fillRect(px - 2, py - 4, 4, 6);
      if (tier !== 'poor' && tier !== 'motley') g.fillStyle(livery, 1).fillRect(px - 1, py - 3, 2, 4); // tabard in the lord's colours
      const helm = tier === 'fine' || tier === 'good' || u.type === 'spearmen' || u.type === 'infantry';
      g.fillStyle(helm ? 0xa8adb5 : 0xe0c4a0, 1).fillCircle(px, py - 6, 1.9);
      if (u.type === 'levy') g.lineStyle(1, 0x6b4a2e, 1).lineBetween(px + 2, py, px + 2 + dx * 4, py - 7 + dy * 4);
      else if (u.type === 'spearmen') { g.lineStyle(1, 0xd8d0b8, 1).lineBetween(px + 2, py + 3, px + 2 + dx * 3, py - 11 + dy * 3); g.fillStyle(trim, 1).fillCircle(px - 2, py - 1, 2); }
      else if (u.type === 'archers') { g.lineStyle(1, 0x3b2a18, 1).beginPath(); g.arc(px + 2, py - 3, 3, -1.2, 1.2); g.strokePath(); g.fillStyle(0x6b4a2e, 1).fillRect(px - 3, py - 4, 1.5, 4); }
      else if (u.type === 'crossbow') { g.lineStyle(1.4, 0x3b2a18, 1).lineBetween(px, py - 3, px + 4, py - 3); g.lineStyle(1, 0x3b2a18, 1).lineBetween(px + 4, py - 5, px + 4, py - 1); }
      else if (u.type === 'guard') { g.lineStyle(1.2, 0xd8d8d8, 1).lineBetween(px + 2, py + 3, px + 2, py - 11); g.fillStyle(0xd8d8d8, 1).fillTriangle(px + 2, py - 11, px + 5, py - 9, px + 2, py - 7); g.fillStyle(0xf1d27a, 1).fillRect(px - 2, py + 1, 4, 1); }
      else if (u.type === 'engineer') { g.fillStyle(0x6b4a2e, 1).fillRect(px - 1, py - 2, 3, 3); }
      else { g.fillStyle(trim, 1).fillRect(px - 4, py - 3, 2.5, 5); g.lineStyle(1, 0xd8d8d8, .9).lineBetween(px + 2, py - 2, px + 2 + dx * 4, py - 7 + dy * 4); }
    }
    if (u.type === 'engineer') { const rx = fx ? 12 * fx : 0, ry = fx ? 0 : 12 * fy; g.fillStyle(0x5a3f28, 1).fillRect(rx - 9, ry - 3, 18, 6); g.fillStyle(0x2e2a24, 1).fillCircle(rx + (fx || 0) * 9, ry + (fy || 0) * 9, 3.5); g.lineStyle(1, 0x8a6d4a, 1).strokeRect(-16, 10, 10, 4); }
    if (u.formation === 'shieldwall') { g.fillStyle(trim, 1); for (const [a, b] of slots.filter(s => s[0] === 6)) { const px = fx ? (a + 3) * fx : b, py = fx ? b : (a + 3) * fy; g.fillRect(px - 2, py - 3, 3, 5); } }
    // the formation's own standard: the colours of the lord who brought it (allies are told apart at a glance)
    if (!u.commander) { g.fillStyle(0x14100b, .3).fillEllipse(18, 17, 6, 2); g.lineStyle(1.4, 0x3b2a18, 1).lineBetween(16, 16, 16, -14); standard(g, 16.7, -14, 11, 8, livery, trim, bannerArms({division: u.kit?.division ?? 'plain'}, u.kit?.owner ?? '').division); }
    g.lineStyle(2, u.side === view.side ? 0xf0e2b8 : 0x2a1a14, .9).strokeRoundedRect(-T / 2 + 3, -T / 2 + 3, T - 6, T - 6, 6);
    if (u.veteran) g.lineStyle(2, 0xf1d27a, 1).beginPath().moveTo(-T / 2 + 6, -T / 2 + 10).lineTo(-T / 2 + 10, -T / 2 + 6).lineTo(-T / 2 + 14, -T / 2 + 10).strokePath();
    if (u.routed) c.setAlpha(.45);
    if (u.commander) drawCommander(c, u.commander, col, u.side);
    else if (u.officer) { const p = scene.add.graphics(); p.lineStyle(1.5, 0x3b2a18, 1).lineBetween(-16, 14, -16, -6); p.fillStyle(col.other, 1).fillTriangle(-16, -6, -6, -3, -16, 0); c.add(p); }
    return c;
  }
  // A small standard in the lord's tinctures and division (a cross or saltire is shown plain, see bannerArms).
  function standard(g, x, y, w, hh, field, other, division) {
    g.fillStyle(field, 1).fillRect(x, y, w, hh); g.fillStyle(other, 1);
    if (/bend/.test(division)) g.fillTriangle(x, y, x + w * .3, y, x + w, y + hh); else if (/per-pale|^pale/.test(division)) g.fillRect(x + w / 2 - (division === 'pale' ? w / 6 : 0), y, division === 'pale' ? w / 3 : w / 2, hh);
    else if (/fess/.test(division)) g.fillRect(x, y + (division === 'fess' ? hh / 3 : hh / 2), w, division === 'fess' ? hh / 3 : hh / 2); else if (division === 'quarterly') g.fillRect(x, y, w / 2, hh / 2).fillRect(x + w / 2, y + hh / 2, w / 2, hh / 2);
    else if (division === 'chevron') g.fillTriangle(x, y + hh, x + w / 2, y + hh * .35, x + w, y + hh); else g.fillCircle(x + w / 2, y + hh / 2, Math.min(w, hh) / 4);
    g.lineStyle(1, 0x1a140e, .85).strokeRect(x, y, w, hh);
  }
  // The commander: their own heraldic banner, horse if mounted, and earned distinctions (never bought).
  // The commander's own figure, baked by the paper-doll renderer from their real appearance and worn items
  // (surcoat in their arms, helm shape, shield, weapon, horse colour and caparison), idle or walking.
  async function prepareFigures() {
    if (FIG.on) { // lane #54: the commander token is the approved knight (bust) or a role marker, never the paper-doll figure
      for (const u of view.units) { const cmd = u.commander; if (!cmd || figures.has(cmd.id)) continue; figures.set(cmd.id, null);
        const portrait = await approvedPortrait(cmd.id).catch(() => null), key = 'cmd54:' + cmd.id; if (!scene) return;
        if (!scene.textures.exists(key)) { const strip = bakeFigureStrip({id: cmd.id, professions: ['commander']}, {res: 3, look: cmd.look, portrait, arms: cmd.heraldry ?? cmd.look?.heraldry, w: 34, h: 46}); const one = document.createElement('canvas'); one.width = strip.frameWidth; one.height = strip.frameHeight; one.getContext('2d').drawImage(strip.canvas, 0, 0, strip.frameWidth, strip.frameHeight, 0, 0, strip.frameWidth, strip.frameHeight); scene.textures.addCanvas(key, one); }
        figures.set(cmd.id, {chip54: key}); }
      render(); return; }
    const pd = await doll().catch(() => null); if (!pd || !scene) return;
    for (const u of view.units) {
      const cmd = u.commander; if (!cmd?.look || figures.has(cmd.id)) continue;
      const mounted = !!cmd.look.worn?.mount, anims = mounted ? ['mounted'] : ['idle', 'walk'], key = 'cmdfig:' + cmd.id;
      try {
        const look = {...cmd.look, heraldry: bannerArms(cmd.look.heraldry, cmd.name)}, sheet = pd.bakeSheet(look, {anims, scale: .5});
        if (!scene.textures.exists(key)) { scene.textures.addCanvas(key, sheet.canvas); const tex = scene.textures.get(key); for (const a of anims) sheet.frames[a].forEach(([x, y, w, h], i) => tex.add(a + i, 0, x, y, w, h)); }
        const seq = a => sheet.frames[a].map((_, i) => ({key, frame: a + i}));
        scene.anims.create({key: key + ':idle', frames: seq(mounted ? 'mounted' : 'idle'), frameRate: mounted ? 4 : 6, repeat: -1});
        scene.anims.create({key: key + ':walk', frames: seq(mounted ? 'mounted' : 'walk'), frameRate: 10, repeat: -1});
        figures.set(cmd.id, {key, first: anims[0] + '0', h: sheet.frameHeight, w: sheet.frameWidth});
        // Their banner: the real arms, painted once and flown on a Phaser Rope so it waves in the wind.
        const arms = bannerArms(cmd.heraldry ?? cmd.look.heraldry, cmd.name), bkey = 'banner:' + cmd.id;
        if (arms && !scene.textures.exists(bkey)) { const cv = document.createElement('canvas'); cv.width = 72; cv.height = 52; pd.drawArms(cv.getContext('2d'), arms, 0, 0, 72, 52, 'banner'); scene.textures.addCanvas(bkey, cv); }
      } catch (e) { console.warn('commander figure unavailable', e.message); figures.set(cmd.id, null); }
    }
    render();
  }
  function drawCommander(c, cmd, col, side) {
    const g = scene.add.graphics(); c.add(g);
    const fig = figures.get(cmd.id);
    if (FIG.on) { if (fig?.chip54) { const sp = scene.add.image(-11, 20, fig.chip54).setOrigin(.5, 1).setScale(30 / 138); c.add(sp); } else { g.fillStyle(col.field, 1).fillRect(-16, 6, 10, 10).fillTriangle(-16, 16, -6, 16, -11, 21); } }
    else if (fig) { const sp = scene.add.sprite(-11, 20, fig.key, fig.first).setOrigin(.5, 58 / 64).setFlipX(side === 1); sp.play(fig.key + ':idle'); c.add(sp); c.setData('figure', sp); c.setData('figureKey', fig.key); }
    else {
    if (cmd.mounted) { g.fillStyle(0x6b4a2e, 1).fillEllipse(-14, 13, 16, 8); g.fillStyle(0x4a321e, 1).fillRect(-21, 12, 2, 6).fillRect(-9, 12, 2, 6); }
    g.fillStyle(col.field, 1).fillRect(-16, 4, 5, 7); g.fillStyle(0xe7c9a4, 1).fillCircle(-13.5, 2, 2.6);
    }
    g.lineStyle(2, 0x3b2a18, 1).lineBetween(-19, 16, -19, -24);
    if (scene.textures.exists('banner:' + cmd.id)) {
      const pts = Array.from({length: 8}, (_, i) => ({x: -36 + i * 72 / 7, y: 0})), rope = scene.add.rope(-9, -17.5, 'banner:' + cmd.id, null, pts);
      rope.setScale(.25); rope.setData('base', pts.map(p => ({...p}))); c.add(rope); ropes.add(rope);
    } else {
      g.fillStyle(col.field, 1).fillRect(-18, -24, 18, 13);
      g.fillStyle(col.other, 1);
      if (/bend/.test(col.division)) g.fillTriangle(-18, -24, -14, -24, 0, -11); else if (/pale/.test(col.division)) g.fillRect(-9, -24, 9, 13); else if (/fess/.test(col.division)) g.fillRect(-18, -18, 18, 7); else g.fillCircle(-9, -17.5, 3.2);
      g.lineStyle(1, 0x1a140e, .8).strokeRect(-18, -24, 18, 13);
    }
    const marks = RANK_MARKS[cmd.heroicRank] ?? 0;
    for (let i = 0; i < Math.min(3, marks); i++) { const sx = -15 + i * 6; g.fillStyle(0xf1d27a, 1).fillTriangle(sx, -27, sx + 2.5, -32, sx + 5, -27).fillTriangle(sx, -30, sx + 2.5, -25, sx + 5, -30); }
    if (marks >= 4) g.lineStyle(1.5, 0xf1d27a, 1).strokeCircle(-9, -17.5, 10);
    if (cmd.renowned) { const glint = scene.add.star(-9, 6, 4, 1.5, 4.5, 0xfff3c4).setAlpha(.9); c.add(glint); scene.tweens.add({targets: glint, alpha: .2, scale: .6, duration: 900, yoyo: true, repeat: -1}); }
  }
  function render() {
    if (!scene) return;
    layers.units.removeAll(true); layers.labels.removeAll(true); layers.zone.clear(); layers.marks.clear(); layers.orders.clear();
    if (view.status === 'deployment' && !view.deployed) {
      const [x0, x1] = view.zone ?? (view.side === 0 ? [0, view.deployDepth - 1] : [view.width - view.deployDepth, view.width - 1]), wz = x1 - x0 + 1;
      layers.zone.fillStyle(0xf0e2b8, .12).fillRect(x0 * T, 0, wz * T, view.height * T).lineStyle(2, 0xf0e2b8, .6).strokeRect(x0 * T + 1, 1, wz * T - 2, view.height * T - 2);
    }
    for (const u of view.units) {
      const p = placements.get(u.id); const at = p && !p.reserve ? {...u, x: p.x, y: p.y, offField: false} : p?.reserve ? {...u, offField: true} : u;
      if (at.offField || at.withdrawn || at.count <= 0) continue;
      const c = drawUnit(at); layers.units.add(c);
      const was = lastPos.get(u.id); lastPos.set(u.id, [at.x, at.y]);
      if (was && (was[0] !== at.x || was[1] !== at.y)) { c.setPosition(was[0] * T + T / 2, was[1] * T + T / 2); const sp = c.getData('figure'), k = c.getData('figureKey'); sp?.play(k + ':walk'); if (sp) sp.setFlipX(at.x < was[0]);
        scene.tweens.add({targets: c, x: at.x * T + T / 2, y: at.y * T + T / 2, duration: 700, ease: 'Sine.easeInOut', onComplete: () => { if (sp?.active) sp.play(k + ':idle'); }}); }
      // The ram strikes home: the formation lunges at the gate three times, with dust at the timbers.
      if (bumps.has(u.id) && view.siege) { const gx = view.siege.gate.x, gy = view.siege.gate.y, dx = Math.sign(gx - at.x) * 12, dy = Math.sign(gy - at.y) * 12, moved = was && (was[0] !== at.x || was[1] !== at.y);
        scene.tweens.add({targets: c, x: at.x * T + T / 2 + dx, y: at.y * T + T / 2 + dy, duration: 170, ease: 'Quad.easeIn', yoyo: true, repeat: 2, delay: moved ? 720 : 120});
        for (let i = 0; i < 6; i++) { const d = scene.add.circle(gx * T + 6, gy * T + T / 2 + (i - 2.5) * 6, 3 + (i % 3), 0xcbbf9e, .7).setDepth(8000); scene.tweens.add({targets: d, x: d.x - 10 - i * 3, y: d.y - 8 + (i % 2) * 12, alpha: 0, scale: 2.2, duration: 900, delay: (moved ? 720 : 120) + i * 60, onComplete: () => d.destroy()}); } }
      const label = scene.add.text(at.x * T + T / 2, at.y * T + T - 2, (u.side === view.side ? '' : '⚔ ') + u.count + (u.routed ? ' ROUTED' : u.side === view.side && typeof u.morale === 'number' && u.morale < 35 ? ' shaken' : ''), {fontFamily: 'Georgia, serif', fontSize: '11px', color: u.side === view.side ? '#fff6e3' : '#ffd2c4', stroke: '#1a140e', strokeThickness: 3}).setOrigin(.5, 1);
      layers.labels.add(label);
    }
    const sel = selected && myUnit(selected);
    if (sel && !sel.offField) {
      layers.marks.lineStyle(3, 0xffe9a8, 1).strokeRect(sel.x * T + 1, sel.y * T + 1, T - 2, T - 2);
      if (view.status === 'active' && ['move', 'charge'].includes(mode) && !chargeAt) for (const [x, y] of sel.reach ?? []) layers.marks.fillStyle(0xffe9a8, .22).fillRect(x * T + 2, y * T + 2, T - 4, T - 4);
      if (view.status === 'active' && ['attack', 'charge'].includes(mode)) for (const t of view.units.filter(t => (mode === 'attack' ? sel.targets?.includes(t.id) : t.side !== view.side && !t.offField))) layers.marks.lineStyle(3, 0xe0624a, .9).strokeRect(t.x * T + 3, t.y * T + 3, T - 6, T - 6);
      if (chargeAt) layers.marks.fillStyle(0xe0a24a, .4).fillRect(chargeAt.x * T + 2, chargeAt.y * T + 2, T - 4, T - 4);
    }
    if (view.siege && !view.siege.breached) { const g = view.siege.gate, f = g.hp / g.max; layers.marks.fillStyle(0x1a140e, .8).fillRect(g.x * T + 4, g.y * T - 8, T - 8, 5).fillStyle(f > .5 ? 0x9fe0a8 : f > .25 ? 0xe0c04a : 0xe0624a, 1).fillRect(g.x * T + 5, g.y * T - 7, (T - 10) * f, 3);
      // The timbers show the damage: splits and splinters grow as the gate weakens.
      const cracks = Math.round((1 - f) * 7); for (let k = 0; k < cracks; k++) { const x0 = g.x * T + 10 + noise(g.x, k, 3) * (T - 20), y0 = g.y * T + 8 + noise(g.x, k, 5) * (T - 16); layers.marks.lineStyle(1.6, 0x1a120a, .9).lineBetween(x0, y0, x0 + (noise(k, g.y, 7) - .5) * 14, y0 + 6 + noise(k, g.y, 9) * 8); }
      layers.labels.add(scene.add.text(g.x * T + T / 2, g.y * T - 10, 'Gate ' + g.hp + '/' + g.max, {fontFamily: 'Georgia, serif', fontSize: '11px', color: '#fff6e3', stroke: '#1a140e', strokeThickness: 3}).setOrigin(.5, 1)); }
    const sp = view.status === 'active' ? siegeProgress(view) : null;
    if (sp?.attacker && sp.ram && !sp.gate.breached) {
      // The ram's road to the gate: a dashed line and the cells still to go.
      const r = view.units.find(u => u.id === sp.ram.id), ax = r.x * T + T / 2, ay = r.y * T + T / 2, bx = sp.gate.x * T + 4, by = sp.gate.y * T + T / 2, len = Math.hypot(bx - ax, by - ay), steps = Math.floor(len / 10);
      for (let k = 0; k < steps; k += 2) layers.marks.lineStyle(2, 0xffe9a8, .7).lineBetween(ax + (bx - ax) * k / steps, ay + (by - ay) * k / steps, ax + (bx - ax) * (k + 1) / steps, ay + (by - ay) * (k + 1) / steps);
      layers.labels.add(scene.add.text(r.x * T + T / 2, r.y * T + 2, sp.ram.atGate ? 'RAM AT GATE' : 'Ram: ' + (sp.ram.distance - 1) + ' to gate', {fontFamily: 'Georgia, serif', fontSize: '10px', color: '#ffe9a8', stroke: '#1a140e', strokeThickness: 3}).setOrigin(.5, 0));
    }
    // Ladders: where the selected foot can go up the wall this turn.
    if (sp?.ladders.available && sel && mode === 'move') for (const [x, y] of sel.reach ?? []) if (WALLISH.has(view.terrain[y * view.width + x])) { const cx = x * T, cy = y * T; layers.marks.lineStyle(2, 0x6b4a2e, 1).lineBetween(cx + 14, cy + 6, cx + 14, cy + T - 6).lineBetween(cx + T - 14, cy + 6, cx + T - 14, cy + T - 6); for (let k = 0; k < 5; k++) layers.marks.lineBetween(cx + 14, cy + 10 + k * 7, cx + T - 14, cy + 10 + k * 7); }
    if (view.status === 'active' && mode === 'commit') for (const [x, y] of view.commitCells) layers.marks.fillStyle(0x9fe0a8, .3).fillRect(x * T + 2, y * T + 2, T - 4, T - 4);
    for (const [id, o] of orders) {
      const u = myUnit(id); if (!u) continue; const from = o.kind === 'commit' ? null : [u.x * T + T / 2, u.y * T + T / 2];
      const tgt = o.target && view.units.find(t => t.id === o.target);
      const to = o.x !== undefined ? [o.x * T + T / 2, o.y * T + T / 2] : tgt ? [tgt.x * T + T / 2, tgt.y * T + T / 2] : null;
      if (from && to) { layers.orders.lineStyle(3, o.kind === 'attack' || o.kind === 'charge' ? 0xe0624a : 0xf0e2b8, .9).lineBetween(from[0], from[1], to[0], to[1]); layers.orders.fillStyle(0xf0e2b8, 1).fillCircle(to[0], to[1], 4); }
      if (o.kind === 'commit') layers.orders.lineStyle(3, 0x9fe0a8, .9).strokeCircle(o.x * T + T / 2, o.y * T + T / 2, T / 3);
      if (from && ['brace', 'rest', 'form', 'hold', 'reform', 'rally', 'withdraw'].includes(o.kind)) layers.orders.lineStyle(2, 0xf0e2b8, .9).strokeCircle(from[0], from[1], T / 2 - 2);
    }
    bumps.clear();
    renderPanel();
  }
  // Camera on the action: the ram and the gate (or your engaged formations), eased; 'Whole field' undoes it.
  function frame(ms = 600) {
    if (!rig || !view) return; const b = actionFrame(view), cam = rig.cam, W = view.width * T, H = view.height * T;
    const fit = Math.min(cam.width / W, cam.height / H), z = Math.max(fit, Math.min(1.6, Math.min(cam.width / ((b.x1 - b.x0 + 1) * T), cam.height / ((b.y1 - b.y0 + 1) * T))));
    // When the action already spans the field, frame the whole field centred (no half-empty view).
    const whole = z <= fit * 1.05, cx = whole ? W / 2 : (b.x0 + b.x1 + 1) * T / 2, cy = whole ? H / 2 : (b.y0 + b.y1 + 1) * T / 2;
    if (!ms) { cam.setZoom(z); cam.centerOn(cx, cy); } else { cam.zoomTo(z, ms, 'Sine.easeInOut'); cam.pan(cx, cy, ms, 'Sine.easeInOut'); }
  }
  function wholeField() { if (!rig || !view) return; const cam = rig.cam, W = view.width * T, H = view.height * T; cam.zoomTo(Math.min(cam.width / W, cam.height / H) * .98, 500); cam.pan(W / 2, H / 2, 500); }
  function setOrder(o) { orders.set(o.unit, o); mode = null; chargeAt = null; const u = myUnit(o.unit); announce('Order given: ' + (u?.name ?? 'formation') + ' will ' + orderWords(o) + ' when you end the turn.'); render(); }
  function tap(x, y) {
    if (!view || busy || x < 0 || y < 0 || x >= view.width || y >= view.height) return;
    const here = view.units.find(u => !u.offField && !u.withdrawn && u.count > 0 && (placements.get(u.id)?.x ?? u.x) === x && (placements.get(u.id)?.y ?? u.y) === y && !placements.get(u.id)?.reserve);
    if (view.status === 'deployment' && !view.deployed) {
      if (here?.side === view.side) { selected = here.id; return render(); }
      const sel = selected && myUnit(selected); if (!sel || sel.arrives) return;
      const [z0, z1] = view.zone ?? (view.side === 0 ? [0, view.deployDepth - 1] : [view.width - view.deployDepth, view.width - 1]), inZone = x >= z0 && x <= z1, ground = view.terrain[y * view.width + x];
      if (!inZone || ['river', 'water'].includes(ground) || here) return flash(inZone ? 'That ground is taken or impassable.' : 'Place formations inside your deployment zone.');
      placements.set(sel.id, {unit: sel.id, x, y}); return render();
    }
    if (view.status !== 'active') return;
    const sel = selected && myUnit(selected);
    if (mode === 'commit' && sel) { if (view.commitCells.some(([cx, cy]) => cx === x && cy === y)) return setOrder({unit: sel.id, kind: 'commit', x, y}); return flash('Reserves enter on your own edge.'); }
    if (mode === 'attack' && sel && here && sel.targets?.includes(here.id)) return setOrder({unit: sel.id, kind: 'attack', target: here.id});
    if (mode === 'rally' && sel && here && sel.rally?.includes(here.id)) return setOrder({unit: sel.id, kind: 'rally', target: here.id});
    if (mode === 'charge' && sel) {
      if (!chargeAt) { if ((sel.reach ?? []).some(([rx, ry]) => rx === x && ry === y)) { chargeAt = {x, y}; flash('Now choose the enemy to charge.'); return render(); } return flash('Choose open ground your horse can reach.'); }
      if (here && here.side !== view.side) return setOrder({unit: sel.id, kind: 'charge', x: chargeAt.x, y: chargeAt.y, target: here.id});
    }
    if (mode === 'move' && sel && (sel.reach ?? []).some(([rx, ry]) => rx === x && ry === y)) return setOrder({unit: sel.id, kind: 'move', x, y});
    if (mode === 'move' && sel && !here) return flash('Refused: ' + sel.name + ' cannot reach that ground this turn. Lit cells are in reach.');
    if (mode === 'attack' && sel && here && here.side !== view.side) return flash('Refused: ' + here.name + ' is out of range or hidden from ' + sel.name + '.');
    if (here?.side === view.side) { selected = here.id; mode = null; chargeAt = null; return render(); }
    if (sel && here && here.side !== view.side && sel.targets?.includes(here.id)) return setOrder({unit: sel.id, kind: 'attack', target: here.id});
    if (sel && (sel.reach ?? []).some(([rx, ry]) => rx === x && ry === y)) return setOrder({unit: sel.id, kind: 'move', x, y});
  }
  function flash(t) { flashText = t; announce(t); renderPanel(); }
  function btn(label, fn, opts = {}) { return h('button', {type: 'button', class: 'ioBtn' + (opts.primary ? ' primary' : '') + (opts.on ? ' tbOn' : ''), disabled: opts.disabled || busy || null, title: opts.why ?? null, onclick: fn, text: label}); }
  async function send(body) {
    busy = true; renderPanel();
    const before = view, given = [...orders.values()];
    if (body.action === 'orders') announce('Orders sent: the turn is being fought…');
    try { await call('/tactical', body); orders.clear(); placements.clear(); mode = null; chargeAt = null; flashText = ''; await refresh(); if (view?.units.some(u => u.commander?.look && !figures.has(u.commander.id))) prepareFigures();
      feedback = body.action === 'orders' && before?.status === 'active' ? orderOutcomes(given, before, view) : [];
      const p = siegeProgress(view), b = before?.siege?.gate?.hp;
      const lines = [view.status === 'resolved' ? 'The battle is over.' : 'Turn ' + before?.turn + ' fought.', ...feedback.map(f => (f.status === 'done' ? 'Accepted: ' : 'Refused: ') + f.text + '.'),
        p && Number.isFinite(b) && b !== p.gate.hp ? 'Gate ' + b + ' → ' + p.gate.hp + ' of ' + p.gate.max + (p.gate.breached ? ': breached.' : '.') : null,
        p?.ram && !p.ram.atGate && view.status === 'active' ? 'Ongoing: the ram is ' + (p.ram.distance - 1) + ' cell(s) from the gate.' : null];
      outcomeNote = body.action === 'deploy' ? ['Accepted: your host is deployed and the battle has begun.'] : lines.filter(Boolean); announce(outcomeNote.join(' '));
      effects(before); }
    catch (e) { flashText = 'Refused: ' + e.message + '. No turn passed; your orders are still set.'; announce(flashText); }
    busy = false; render();
  }
  // Battle feedback with Phaser's own camera effects: the gate giving way, a charge striking home, a storm on the wall.
  function effects(before) {
    if (!scene || !view) return;
    if (view.terrain.join() !== terrainSig) drawGround();
    const fresh = (view.log ?? []).filter(l => l.turn > lastLogTurn); lastLogTurn = view.log?.at(-1)?.turn ?? lastLogTurn;
    const said = fresh.flatMap(l => l.events).join(' ');
    const cam = scene.cameras.main;
    for (const u of view.units) if (u.side === view.side && fresh.some(l => l.events.includes(u.name + ' rammed the gate'))) bumps.add(u.id);
    if (follow && view.siege && view.status === 'active') frame(700); else if (view.status === 'resolved') wholeField();
    if (/gate gave way/.test(said)) { cam.shake(450, .012); cam.flash(260, 255, 236, 200); }
    else if (bumps.size) cam.shake(140, .004);
    else if (/ charged /.test(said)) cam.shake(220, .005);
    else if (/went up the ladders/.test(said)) cam.shake(160, .003);
  }
  // Standing orders for one formation (its officer follows them whenever it has no order). No turn passes.
  async function standing(u, patch) {
    busy = true; renderPanel();
    try { await call('/tactical', {action: 'standing', unit: u.id, ...u.standing, ...patch}); const keep = new Map(orders); await refresh(); for (const [k, o] of keep) orders.set(k, o); }
    catch (e) { flashText = e.message; }
    busy = false; render();
  }
  function standingCard(u) {
    const st = u.standing; if (!st || u.side !== view.side) return null;
    return h('div', {class: 'tbStanding'}, h('p', {class: 'tbSmall', text: 'Standing orders' + (u.officer ? ' (carried out by ' + u.officer.name + ')' : '') + ':'}),
      h('div', {class: 'tbActs'}, ...POSTURES.map(([k, l]) => btn(l, () => standing(u, {posture: k}), {on: st.posture === k}))),
      h('div', {class: 'tbActs'}, ...[[null, 'Never withdraw'], [30, '30% lost'], [50, '50%'], [70, '70%']].map(([v, l]) => btn(v ? 'Withdraw at ' + l : l, () => standing(u, {withdrawAt: v}), {on: st.withdrawAt === v})),
        btn(st.pursue ? 'Pursue: yes' : 'Pursue: no', () => standing(u, {pursue: !st.pursue}))));
  }
  // The commander up close: their own figure and arms from appearance.js and the paper doll, their record and
  // the storied arms they carry, each with what is documented of it.
  function commanderCard(c) {
    const fig = h('canvas', {class: 'tbPortrait', width: 96, height: 128, 'aria-label': 'Portrait of ' + c.name});
    if (FIG.on) { fig.width = 192; fig.height = 256; fig.style.width = '96px'; fig.style.height = '128px'; // lane #54: knight art / approved portrait / role marker; never drawFigure
      approvedPortrait(c.id).catch(() => null).then(portrait => { const ctx = fig.getContext('2d'); fig.dataset.kind = drawFigureArt(ctx, {id: c.id, name: c.name, professions: ['commander']}, {x: 6, y: 6, w: 180, h: 244, shownH: 120, look: c.look, portrait, arms: c.heraldry ?? c.look?.heraldry, label: 'Commander'}); }); }
    else doll().then(pd => { const ctx = fig.getContext('2d'); if (c.look) pd.drawFigure(ctx, {...c.look, heraldry: bannerArms(c.look.heraldry, c.name)}, {anim: c.mounted ? 'mounted' : 'idle', t: 0, scale: c.mounted ? .8 : 1, y: c.mounted ? 120 : 116}); if (c.heraldry) pd.drawArms(ctx, bannerArms(c.heraldry, c.name), 66, 6, 24, 28); }).catch(() => {});
    const rec = c.record;
    return h('div', {class: 'tbCmd tbCmdRow'}, fig, h('div', {},
      h('b', {text: c.name}),
      h('p', {class: 'tbSmall', text: [c.heroicRank !== 'unproven' ? c.heroicRank[0].toUpperCase() + c.heroicRank.slice(1) + ' commander' : 'Commander', rec?.commission ? 'commission: ' + rec.commission : null, c.mounted ? 'mounted on ' + (c.mount ?? 'a horse') : 'on foot', c.weapon ? 'bears ' + c.weapon : null, c.armour.length ? 'wears ' + c.armour.join(', ') : null].filter(Boolean).join(' · ')}),
      rec ? h('p', {class: 'tbSmall', text: 'Record: ' + rec.victories + ' victories, ' + rec.defeats + ' defeats' + (c.heroicDeeds ? ', ' + c.heroicDeeds + ' recorded deeds' : '')}) : null,
      c.distinctions.length ? h('p', {class: 'tbHonor', text: '★ ' + c.distinctions.join(' · ')}) : null,
      ...(c.storied ?? []).map(g => h('p', {class: 'tbHonor', text: '✦ ' + g.name + ' (' + g.fame + ')' + (g.epithet ? ': ' + g.epithet : '')})),
      !c.storied?.length && c.renowned ? h('p', {class: 'tbHonor', text: '✦ carries a storied heirloom'}) : null));
  }
  function unitCard(u) {
    const c = u.commander;
    return h('div', {class: 'tbUnit'},
      h('div', {class: 'tbUnitHead'}, h('b', {text: u.name}), h('span', {text: TYPE_LABEL[u.type] ?? u.type})),
      h('div', {class: 'ioChips'}, chip('soldiers', u.count + (u.initial ? '/' + u.initial : ''), 'men'), chip('day', typeof u.morale === 'number' ? u.morale : u.morale, 'morale', typeof u.morale === 'number' && u.morale < 35 ? 'bad' : undefined),
        u.fatigue !== undefined ? chip('road', u.fatigue, 'fatigue', u.fatigue > 60 ? 'warn' : undefined) : null, u.ammo ? chip('distance', u.ammo, 'volleys') : null, u.hidden ? chip('eye', 'hidden', 'unseen by the enemy') : null),
      h('p', {class: 'tbSmall', text: [FORM_LABEL[u.formation], u.kit ? TIER[u.kit.tier] : null, u.kit?.owner ? 'men of ' + u.kit.owner : null, u.veteran ? 'veterans' : null, u.routed ? 'routed' : null, u.reserve ? 'in reserve' : null, u.arrives ? 'arriving on turn ' + u.arrives : null,
        u.mixed ? 'mixed: ' + Object.entries(u.mixed).map(([k, n]) => n + ' ' + k).join(', ') : null].filter(Boolean).join(' · ')}),
      c ? commanderCard(c) : null,
      u.officer ? h('p', {class: 'tbSmall', text: 'Led by ' + u.officer.name + (u.officer.heroicRank && u.officer.heroicRank !== 'unproven' ? ' (' + u.officer.heroicRank + ')' : '')}) : null);
  }
  function renderPanel() {
    if (!view) return;
    const head = h('div', {class: 'tbHead'}, h('small', {text: (view.place?.name ?? 'The field') + ' · ' + view.terrainKind + ' · ' + view.weather}),
      h('h3', {text: view.status === 'deployment' ? 'Deploy your host' : view.status === 'active' ? 'Turn ' + view.turn + ' of ' + view.maxTurns : 'The battle is over'}),
      btn('Leave field view', close));
    const parts = [head, h('div', {class: 'tbActs tbCam'}, btn(follow ? 'Following the action' : 'Follow the action', () => { follow = true; frame(500); renderPanel(); }, {on: follow}), btn('Whole field', () => { follow = false; wholeField(); renderPanel(); }))];
    const status = [];
    if (view.siege) { const g = view.siege.gate, sp = siegeProgress(view); status.push(h('div', {class: 'tbGate', role: 'meter', 'aria-label': 'Gate health', 'aria-valuemin': '0', 'aria-valuemax': String(g.max), 'aria-valuenow': String(g.hp)}, h('span', {text: view.siege.breached ? 'The gate is breached' : 'Gate ' + g.hp + '/' + g.max}), h('i', {style: 'width:' + Math.round(100 * g.hp / g.max) + '%'})));
      if (sp.attacker && view.status !== 'resolved') status.push(h('ul', {class: 'tbSiege', 'aria-label': 'Siege progress'},
        h('li', {text: sp.ram ? 'Ram — ' + sp.ram.name + ' (' + sp.ram.count + ' engineers): ' + (sp.gate.breached ? 'the gate is down' : sp.ram.atGate ? (sp.ram.canRam ? 'at the gate, ready to ram' : 'at the gate') : (sp.ram.distance - 1) + ' cell(s) from the gate') : 'Ram — none on the field: foot beside the gate can still hack at it, more slowly.'}),
        h('li', {text: 'Ladders — ' + (sp.ladders.available ? 'carried. On the wall: ' + (sp.ladders.onWall.join(', ') || 'no one yet') : 'none (no engineers or siege equipment)')}),
        sp.ladders.inside.length ? h('li', {text: 'Inside the walls: ' + sp.ladders.inside.join(', ')}) : null,
        h('li', {text: 'Supply — ' + (sp.supply ?? 100) + '%' + ((sp.supply ?? 100) < 20 ? ': starving, morale falls each turn' : (sp.supply ?? 100) < 40 ? ': short, the men began tired' : ': fed')})));
      status.push(h('p', {class: 'tbSmall', text: view.siege.attacker ? 'Ram the gate with foot beside it; ' + (view.siege.ladders ? 'ladders can take an unmanned stretch of wall (at a cost). ' : 'without engineers you have no ladders. ') + 'Not inside by dusk, the storm fails.' : 'Hold the wall until dusk and the storm has failed.'})); }
    if (view.river && view.status === 'active') status.push(h('p', {class: 'tbSmall', text: 'Two fords and a bridge cross the river. Men in a ford fight badly. If no one contests a crossing for three turns after turn ' + view.river.deadline + ', the day ends there.'}));
    if (view.supply !== undefined && view.supply < 60) status.push(h('p', {class: 'tbSmall', text: view.supply < 20 ? 'Your host is starving: it loses heart every turn.' : 'Your host is short of food: it began the day tired.'}));
    parts.push(...status);
    if (flashText) parts.push(consequence({why: flashText}));
    if (outcomeNote?.length && view.status !== 'deployment') parts.push(h('div', {class: 'tbFeedback', 'aria-label': 'Last turn'}, ...outcomeNote.map(t => h('p', {class: /^Refused/.test(t) ? 'tbRefused' : /^Accepted/.test(t) ? 'tbAccepted' : /^Ongoing/.test(t) ? 'tbOngoing' : 'tbSmall', text: (/^Refused/.test(t) ? '✗ ' : /^Accepted/.test(t) ? '✓ ' : /^Ongoing/.test(t) ? '… ' : '') + t}))));
    // Your formations: select from the list as well as on the field (keyboard and screen readers), with true counts.
    if (view.status !== 'resolved') { const own = view.units.filter(u => u.side === view.side && !u.withdrawn && u.count > 0);
      if (own.length) parts.push(h('div', {class: 'tbRoster', role: 'group', 'aria-label': 'Your formations'}, ...own.map(u => h('button', {type: 'button', class: 'tbRow' + (u.id === selected ? ' tbOn' : ''), 'aria-pressed': u.id === selected ? 'true' : 'false', onclick: () => { selected = u.id; mode = null; chargeAt = null; render(); },
        'aria-label': u.name + ', ' + u.count + ' men, morale ' + u.morale + (orders.get(u.id) ? ', order: ' + orderWords(orders.get(u.id)) : '')},
        h('b', {text: u.name}), h('span', {text: u.count + (u.initial ? '/' + u.initial : '') + ' men'}), h('i', {class: 'tbMor', style: 'width:' + (typeof u.morale === 'number' ? u.morale : 50) + '%', title: 'morale ' + u.morale}), orders.get(u.id) ? h('em', {text: '→ ' + orderWords(orders.get(u.id))}) : u.routed ? h('em', {text: 'routed'}) : u.offField ? h('em', {text: u.reserve ? 'reserve' : 'arriving'}) : null))));
      parts.push(h('p', {class: 'tbSmall tbTruth', text: 'Counts are exact. Each formation is drawn with up to ' + MAX_FIGURES + ' representative figures, never more than its real men. Soldier figures are PROVISIONAL art.'})); }
    const sel = selected && myUnit(selected);
    if (view.status === 'deployment' && !view.deployed) {
      parts.push(consequence({notes: ['Tap one of your formations, then tap ground inside the lit zone to place it. Up to half may wait in reserve and enter from your edge later. Allies marked as arriving join on their own.']}));
      if (sel) { const p = placements.get(sel.id); parts.push(unitCard(sel), h('div', {class: 'tbActs'}, btn(p?.reserve ? 'Return to the line' : 'Hold in reserve', () => { if (p?.reserve) placements.delete(sel.id); else placements.set(sel.id, {unit: sel.id, reserve: true}); render(); }, {disabled: !!sel.arrives}))); }
      parts.push(h('div', {class: 'tbActs'}, btn('Begin the battle', () => send({action: 'deploy', placements: [...placements.values()]}), {primary: true})));
      const res = view.units.filter(u => u.side === view.side && (placements.get(u.id)?.reserve || u.arrives));
      if (res.length) parts.push(h('p', {class: 'tbSmall', text: 'Off the field: ' + res.map(u => u.name + (u.arrives ? ' (arrives turn ' + u.arrives + ')' : ' (reserve)')).join(', ')}));
    } else if (view.status === 'active') {
      if (sel) {
        parts.push(unitCard(sel));
        if (sel.offField && sel.reserve) parts.push(h('div', {class: 'tbActs'}, btn('Commit from reserve', () => { mode = 'commit'; render(); }, {on: mode === 'commit'})));
        else if (!sel.offField && !sel.routed) {
          const mounted = ['cavalry', 'lightCavalry'].includes(sel.type);
          parts.push(h('div', {class: 'tbActs'},
            btn('Move', () => { mode = 'move'; render(); }, {on: mode === 'move', disabled: !sel.reach?.length || sel.formation === 'shieldwall', why: sel.formation === 'shieldwall' ? 'A shield wall cannot march' : null}),
            btn('Attack', () => { mode = 'attack'; render(); }, {on: mode === 'attack', disabled: !sel.targets?.length, why: sel.targets?.length ? null : 'No enemy in reach'}),
            mounted ? btn('Charge', () => { mode = 'charge'; chargeAt = null; render(); }, {on: mode === 'charge'}) : btn('Brace', () => setOrder({unit: sel.id, kind: 'brace'}), {disabled: ['archers', 'crossbow'].includes(sel.type)}),
            btn('Rest', () => setOrder({unit: sel.id, kind: 'rest'})),
            sel.assault ? btn('Ram the gate', () => setOrder({unit: sel.id, kind: 'assault'}), {primary: true}) : null,
            sel.rally?.length ? btn('Rally', () => { mode = 'rally'; render(); }, {on: mode === 'rally'}) : null,
            (view.side === 0 ? sel.x <= 1 : sel.x >= view.width - 2) ? btn('Withdraw', () => setOrder({unit: sel.id, kind: 'withdraw'})) : null),
            h('div', {class: 'tbActs'}, ...(sel.forms ?? []).map(f => btn(FORM_LABEL[f], () => setOrder({unit: sel.id, kind: 'form', formation: f}), {on: sel.formation === f}))),
            h('div', {class: 'tbActs'}, ...[['↑', [0, -1]], ['↓', [0, 1]], ['←', [-1, 0]], ['→', [1, 0]]].map(([l, f]) => btn('Face ' + l, () => setOrder({unit: sel.id, kind: 'reform', facing: f})))));
        }
        if (!sel.routed) parts.push(standingCard(sel));
        const o = orders.get(sel.id); if (o) parts.push(h('p', {class: 'tbSmall', text: 'Order: ' + o.kind + (o.target ? ' → ' + (view.units.find(t => t.id === o.target)?.name ?? '') : '')}), btn('Cancel order', () => { orders.delete(sel.id); render(); }));
      } else parts.push(consequence({notes: ['Tap a formation to command it. Untouched formations hold their ground. ' + (view.hiddenEnemy ? view.hiddenEnemy + ' enemy formation(s) are out of sight.' : '')]}));
      const reserves = view.units.filter(u => u.side === view.side && u.offField && u.count > 0);
      if (reserves.length) parts.push(h('div', {class: 'tbActs'}, ...reserves.map(u => btn((u.reserve ? 'Reserve: ' : 'Arriving: ') + u.name, () => { selected = u.id; mode = null; render(); }, {disabled: !u.reserve}))));
      if (orders.size) parts.push(h('div', {class: 'tbFeedback', 'aria-label': 'Orders waiting'}, ...[...orders.values()].map(o => h('p', {class: 'tbOngoing', text: '… ' + (myUnit(o.unit)?.name ?? o.unit) + ' will ' + orderWords(o) + ' (waiting for End turn)'}))));
      parts.push(h('div', {class: 'tbActs tbMain'}, btn('End turn (' + orders.size + ' orders)', () => send({action: 'orders', orders: [...orders.values()], turn: view.turn}), {primary: true}),
        btn('Sound the retreat', async () => { if (await askConfirm('Retreat from the field? Formations in contact with the enemy will lose men to the pursuit.', {title: 'Retreat', confirmLabel: 'Retreat'})) send({action: 'retreat', turn: view.turn}); }),
        btn('Surrender', async () => { if (await askConfirm('Surrender? Every soldier still with you, and you, will be taken prisoner.', {title: 'Surrender', confirmLabel: 'Surrender'})) send({action: 'surrender', turn: view.turn}); })));
    } else if (view.status === 'deployment') parts.push(stateBox('loading', 'Waiting for the field…'));
    if (view.status === 'resolved') {
      const r = view.report, res = view.result;
      const OUT = {stormed: 'The walls were carried before dusk.', repulsed: 'Night fell and the assault was beaten off.', retreat: 'A host sounded the retreat.', surrender: 'A host surrendered.', field: 'One host was driven from the field.', nightfall: 'Night fell on the field.', 'stand-down': 'Both hosts stood down.'};
      const SIEGE = {carried: 'The town is taken: the kingdom passes to you exactly as when a siege completes.', repulsed: 'The siege goes on: this assault is counted, and a gate broken in it adds to the siege works.', 'broken off': 'The siege goes on: the assault was broken off and is counted.'};
      parts.push(h('div', {class: 'tbOutcome', role: 'status'}, h('h4', {text: (view.winner === 'you' ? 'Victory. ' : view.winner === 'enemy' ? 'Defeat. ' : 'Undecided. ') + (OUT[view.outcome] ?? '')}),
        res?.summary ? h('p', {text: res.summary}) : null, res?.siege ? h('p', {class: 'tbHonor', text: SIEGE[res.siege] ?? res.siege}) : null,
        view.siege ? h('p', {class: 'tbSmall', text: 'Gate at the end: ' + (view.siege.breached ? 'breached' : view.siege.gate.hp + '/' + view.siege.gate.max) + '.'}) : null));
      if (r) parts.push(h('table', {class: 'tbReport'}, h('tr', {}, h('th', {text: ''}), h('th', {text: 'Began'}), h('th', {text: 'Stand'}), h('th', {text: 'Fallen'}), h('th', {text: 'Taken'})),
        ...r.map(x => h('tr', {}, h('td', {text: x.side === view.side ? 'Yours' : 'Enemy'}), h('td', {text: x.initial}), h('td', {text: x.survivors}), h('td', {text: x.fallen}), h('td', {text: x.captured})))));
      if (res?.fates?.length) parts.push(h('div', {class: 'tbRecent'}, h('h4', {text: 'Named fates'}), ...res.fates.map(f => h('p', {text: f.name + ': ' + f.fate + (f.item ? ' (' + f.item + ' taken)' : '')}))));
      parts.push(h('p', {class: 'tbSmall', text: 'Of the fallen, about four in ten are dead; the wounded go home to their villages to recover. Prisoners are held in the victor\'s war ledger.'}), h('div', {class: 'tbActs'}, btn(view.siege ? 'Return to the siege lines' : 'Return to the realm', close, {primary: true})));
    }
    const log = view.log?.slice(-3).reverse() ?? [];
    if (log.length) parts.push(h('div', {class: 'tbLog'}, ...log.map(l => h('p', {}, h('b', {text: 'Turn ' + l.turn + ': '}), l.events.slice(0, 8).join('; ')))));
    panel.replaceChildren(...parts);
  }
  globalThis.__ioBattle = {get view() { return view; }, tap, select(id) { selected = id; mode = null; render(); }, setMode(m) { mode = m; render(); }, orders, placements, render, frame, get feedback() { return feedback; }, get note() { return outcomeNote; }, get live() { return live.textContent; },
    cellToScreen(x, y) { const c = rig?.cam; if (!c) return null; const r = stage.getBoundingClientRect(); return [r.left + ((x + .5) * T - c.worldView.x) * c.zoom, r.top + ((y + .5) * T - c.worldView.y) * c.zoom]; }};
}

let styled = false;
function styles() {
  if (styled) return; styled = true;
  document.head.append(h('style', {id: 'tbStyles', text: `
.tbRoot{position:fixed;inset:0;z-index:3900;display:grid;grid-template-columns:1fr 340px;background:#1b1916;color:#eadfc8}
.tbStage{position:relative;min-height:0;overflow:hidden;outline:none}.tbStage canvas{display:block}
.tbPanel{overflow:auto;padding:12px 14px 18px;border-left:1px solid #6f6046;background:linear-gradient(#2a2622,#211e1b)}
.tbHead small{color:#c9aa71;letter-spacing:.06em;text-transform:uppercase;font-size:.72rem}.tbHead h3{margin:2px 0 8px;font-family:Georgia,serif;color:#f3e7cc}
.tbHead .ioBtn{position:absolute;top:10px;right:12px;min-height:34px;padding:6px 12px}.tbPanel{position:relative}
.tbActs{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.tbActs .ioBtn{padding:7px 11px;min-height:38px}.tbOn{outline:2px solid #ffe9a8}
.tbMain{border-top:1px solid rgba(201,170,113,.25);padding-top:10px}
.tbUnit{background:#1c1a17;border:1px solid #4f4535;border-radius:8px;padding:8px 10px;margin:6px 0}.tbUnitHead{display:flex;justify-content:space-between;gap:8px}.tbUnitHead span{color:#bfae8c}
.tbSmall{color:#bfae8c;font-size:.86rem;margin:4px 0}.tbHonor{color:#f1d27a;font-size:.86rem;margin:3px 0}.tbCmd{border-top:1px solid #3d362a;margin-top:6px;padding-top:6px}
.tbLog p,.tbRecent p{font-size:.84rem;color:#cdbd9c;margin:4px 0}.tbRecent h4{margin:10px 0 4px;color:#c9aa71}
.tbCmdRow{display:flex;gap:10px;align-items:flex-start}.tbPortrait{width:72px;height:96px;flex:none;background:radial-gradient(#3a3328,#1c1a17);border:1px solid #6f6046;border-radius:6px}
.tbGate{position:relative;height:18px;background:#1c1a17;border:1px solid #6f6046;border-radius:4px;margin:4px 0;overflow:hidden}.tbGate i{position:absolute;inset:0 auto 0 0;background:#7a5a3a}.tbGate span{position:relative;z-index:1;font-size:.78rem;padding:0 6px;color:#f3e7cc}
.tbStanding{border-top:1px dashed #4f4535;margin-top:6px}
.tbLive{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.tbSiege{list-style:none;margin:4px 0 8px;padding:0;font-size:.84rem;color:#e6d8b8}.tbSiege li{margin:3px 0;padding-left:10px;border-left:2px solid #c9aa71}
.tbFeedback{background:#1c1a17;border:1px solid #4f4535;border-radius:8px;padding:4px 10px;margin:6px 0}.tbFeedback p{margin:4px 0;font-size:.86rem}
.tbAccepted{color:#a8e0b0}.tbRefused{color:#f0a090}.tbOngoing{color:#ffe9a8}
.tbRoster{display:grid;gap:4px;margin:6px 0}.tbRow{display:grid;grid-template-columns:1fr auto;gap:2px 8px;text-align:left;background:#1c1a17;border:1px solid #4f4535;border-radius:6px;padding:6px 8px;color:#eadfc8;min-height:44px;font:inherit;cursor:pointer}
.tbRow span{color:#bfae8c;font-size:.84rem}.tbRow em{grid-column:1/-1;color:#ffe9a8;font-size:.8rem;font-style:normal}.tbMor{grid-column:1/-1;height:3px;background:#9fe0a8;border-radius:2px;display:block}
.tbTruth{border-top:1px dotted #4f4535;padding-top:4px}.tbOutcome{border:1px solid #c9aa71;border-radius:8px;padding:6px 10px;margin:6px 0;background:#241f18}.tbOutcome h4{margin:4px 0;font-family:Georgia,serif;color:#f3e7cc}
.tbCam .ioBtn{min-height:32px;padding:4px 10px;font-size:.82rem}
.tbReport{width:100%;border-collapse:collapse;font-size:.9rem;margin:6px 0}.tbReport td,.tbReport th{border-bottom:1px solid #3d362a;padding:4px;text-align:right}.tbReport td:first-child{text-align:left}
@media (max-width:899px){.tbRoot{grid-template-columns:1fr;grid-template-rows:56vh 1fr}.tbPanel{border-left:0;border-top:1px solid #6f6046;padding-bottom:calc(18px + env(safe-area-inset-bottom))}}
`}));
}
