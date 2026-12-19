// Graphical settlement (graphics-011, first milestone) on the shared Phaser layer (game-engine.js).
// One canonical settlement as an interactive tilemap: selectable buildings, the real people who are
// present walking its lanes, the player's own character, a tavern or library interior reached by a scene
// transition, weather, chimney smoke and a hearth, and an equipment interface. Every fact comes from
// GET /settlement, /exploration and /state; every action is an existing route. The DOM list beside the
// canvas mirrors the scene for keyboards and screen readers, and is the whole UI if WebGL fails.
import {TILE, createGame, loadPhaser, loadSheets, cameraRig, walker, weather, chimneySmoke, hearthFire, metrics} from './game-engine.js?v=4';
import {SHEETS, settlementMap, interiorMap, walkPath, frameFor, tintFor, ITEM_ICONS} from './settlement-map.js?v=1';
import {portraitSVG, describePerson, rng} from './settlement-art.js?v=2';

let instance = null, PH = null, refreshing = null;
// Re-read the authoritative view (after travel, a new day, an encounter). Coalesces bursts of refreshes and
// skips any within 4 s of the last load, to stay well inside the API rate limit.
export function refreshSettlement() {
  if (!instance || refreshing) return refreshing;
  if (performance.now() - instance.loadedAt < 4000) return null;
  return refreshing = instance.reload().catch(e => console.warn('settlement refresh', e)).finally(() => { refreshing = null; });
}
export async function mountSettlement(host, ctx) {
  if (instance && instance.placeId === ctx.placeId) { instance.attach(host, ctx); await refreshSettlement(); return instance; }
  instance?.destroy();
  instance = await createInstance(host, ctx);
  return instance;
}

const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const VENUES = ['tavern', 'library'];

async function createInstance(host, ctx) {
  const started = performance.now();
  const root = el('section', {className: 'ioTown'}); root.setAttribute('aria-label', 'Settlement view');
  root.innerHTML = '<div class="ioTownHead"></div><div class="ioTownStage" tabindex="0" aria-label="Settlement scene. Arrow keys move you, or pan when you are not here. Plus and minus zoom. Enter uses the nearest door."></div><div class="ioTownPanel" aria-live="polite"></div><details class="ioTownList" open><summary>Places and people here</summary><div></div></details>';
  const head = root.querySelector('.ioTownHead'), stage = root.querySelector('.ioTownStage'), panel = root.querySelector('.ioTownPanel'), list = root.querySelector('.ioTownList div');
  let view = null, ex = null, map = null, room = null, venue = null, game = null, selected = null, destroyed = false;
  const api = (p, b) => ctx.api(p, b);
  const self = {placeId: ctx.placeId, root, loadedAt: 0,
    attach(h, c) { ctx = c; if (root.parentNode !== h) h.append(root); },
    async reload() { await load(); },
    destroy() { destroyed = true; try { game?.destroy(true); } catch {} root.remove(); if (instance === self) instance = null; }};
  host.append(root);

  async function load() {
    self.loadedAt = performance.now();
    view = await api('/settlement?place=' + encodeURIComponent(self.placeId)); ex = view.exploration ?? {}; // one request: the route includes your journey, encounter and company
    venue = view.establishments.find(e => e.id === view.viewer.venue && VENUES.includes(e.type)) ?? null;
    map = settlementMap(view);
    room = venue ? interiorMap(venue.type, venue.id) : null;
    const sig = JSON.stringify([mode(), view.day, view.viewer, view.people.map(p => p.id + p.present), ex.encounter?.contact, ex.journey?.due, (ex.contacts ?? []).map(c => c.id), view.region.weather, view.region.season]);
    const changed = sig !== lastSig; lastSig = sig;
    if (!changed && game) return; // nothing visible changed: keep the camera where the player left it
    renderHead(); renderList();
    if (game) show();
  }
  let lastSig = null;
  const mode = () => venue ? 'interior' : 'town';

  // --- DOM: header, accessible list, selection panel, equipment ---------------------------------
  function renderHead() {
    const r = view.region, v = view.viewer;
    head.replaceChildren(el('h3', {textContent: view.place.name + (venue ? ' \u00b7 ' + venue.name : '')}));
    head.append(el('p', {className: 'ioNote', textContent: [view.place.type, r.name + (r.ruler ? ', ruled by ' + r.ruler : ''), r.prosperity, r.season, r.weather, r.war ? 'at war' : null, view.presentCount + ' named ' + (view.presentCount === 1 ? 'person' : 'people') + ' here now, ' + view.residents + ' living here'].filter(Boolean).join(' \u00b7 ')}));
    const j = ex?.journey;
    if (j) {
      const to = view.establishments.find(e => e.id === j.destination)?.name ?? (j.destination === view.place.id ? view.place.name : 'your destination');
      head.append(el('p', {className: 'ioTownAway', textContent: 'You are on the way to ' + to + ', arriving on day ' + j.due + ' (today is day ' + view.day + ').'}));
    } else if (v.marching) {
      head.append(el('p', {className: 'ioTownAway', textContent: 'You are travelling with your soldiers or caravan. Walk the streets once the march ends (see Military or Market).'}));
    } else if (!v.present) {
      head.append(el('p', {className: 'ioTownAway', textContent: v.sameRegion ? 'You are looking at this settlement from afar. Travel here to meet people and use its buildings.' : 'You can see this settlement, but it lies outside your region.'}));
      if (v.sameRegion) actionButton(head, 'Travel to ' + view.place.name + ' (about a day and 1 food)', () => api('/personal-travel', {destination: view.place.id}));
    }
    const enc = ex?.encounter;
    if (enc) { // the simulation stops you on arrival; nothing else moves until you answer
      const box = el('div', {className: 'ioTownEncounter ioCard'}, el('h4', {textContent: 'On the road: ' + enc.name}), el('p', {textContent: 'A ' + enc.kind + ', ' + enc.name + ', stops you. Listening sharpens your insight a little and they will remember meeting you; moving on costs nothing. You cannot travel further until you answer.'}));
      actionButton(box, 'Listen to ' + enc.name, () => api('/road-encounter', {choice: 'listen'}));
      actionButton(box, 'Excuse yourself and move on', () => api('/road-encounter', {choice: 'continue'}));
      head.append(box);
    }
    const gear = el('button', {type: 'button', className: 'ioTownGearBtn', textContent: 'Equipment'}); gear.setAttribute('aria-expanded', 'false');
    gear.onclick = () => { const open = gear.getAttribute('aria-expanded') !== 'true'; gear.setAttribute('aria-expanded', String(open)); open ? renderGear() : root.querySelector('.ioGear')?.remove(); };
    head.append(gear);
  }
  function renderList() {
    list.replaceChildren();
    const items = venue ? (ex.contacts ?? []).map(c => ({kind: 'patron', id: c.id, label: c.name + ' (inside)', ref: c}))
      : [...map.buildings.filter(b => b.interactive).map(b => ({kind: 'building', id: b.id, label: b.name, ref: b})),
        ...view.people.map(p => ({kind: 'person', id: p.id, label: p.name + (p.present ? ' \u2014 here now' : ' \u2014 away'), ref: p}))];
    if (venue) items.push({kind: 'exit', id: 'exit', label: 'Leave ' + venue.name, ref: {id: 'exit'}});
    if (!items.length) list.append(el('p', {textContent: 'No public buildings or people to show here yet.'}));
    for (const it of items) { const b = el('button', {type: 'button', textContent: it.label}); b.dataset.id = it.id; b.dataset.kind = it.kind === 'building' ? it.ref.kind : it.kind; b.onclick = () => select(it.kind, it.ref, true); list.append(b); }
  }
  function actionButton(parent, label, run, {confirmText} = {}) {
    const b = el('button', {type: 'button', textContent: label, className: 'ioTownAct'});
    b.onclick = async () => {
      if (confirmText && !confirm(confirmText)) return;
      b.disabled = true; const status = document.getElementById('status');
      try { await run(); if (status) status.textContent = ''; flash(label + ' \u2014 done.'); await load(); ctx.onChanged?.(); }
      catch (e) { if (status) status.textContent = e.message; flash(e.message, true); }
      finally { b.disabled = false; }
    };
    parent.append(b); return b;
  }
  function flash(text, error) { const p = el('p', {className: error ? 'ioTownError' : 'ioTownDone', textContent: text}); panel.prepend(p); setTimeout(() => p.remove(), 7000); }
  const nav = (label, page) => el('button', {type: 'button', textContent: label, onclick: () => ctx.navigate?.(page)});

  function select(kind, ref, fromList) {
    selected = {kind, id: ref.id};
    panel.replaceChildren();
    const v = view.viewer;
    if (kind === 'exit') actionButton(panel, 'Step back out into ' + view.place.name + ' (takes the rest of the day)', () => api('/personal-travel', {destination: view.place.id}));
    else if (kind === 'person' || kind === 'patron') {
      const p = view.people.find(x => x.id === ref.id) ?? {...ref, age: null, professions: [], resident: false, present: true, trust: 0};
      const card = el('div', {className: 'ioTownPerson'}); card.innerHTML = portraitSVG(p.id, {age: p.age ?? 30, name: p.name, size: 88});
      card.append(el('div', {}, el('h4', {textContent: p.name}), el('p', {textContent: p.age ? describePerson(p) : p.name + ' is here, inside ' + (venue?.name ?? 'the building') + '.'})));
      panel.append(card);
      const partners = new Set((ctx.state?.options?.courtship?.partners ?? []).map(x => x.id));
      if (kind === 'patron') {
        if (ref.requiresConsent) actionButton(panel, 'Ask ' + p.name + ' to agree to talk', () => api('/conversation-consent', {other: p.id, accept: true}));
        actionButton(panel, 'Speak with ' + p.name, () => api('/tavern-conversation', {other: p.id}));
      } else if (v.present && p.present) {
        panel.append(el('p', {className: 'ioNote', textContent: 'Conversation happens inside a tavern. Invite ' + p.name + ' to a gathering to build trust; trust raises what they will agree to.'}));
        actionButton(panel, 'Invite ' + p.name + ' to dinner at your table (costs gold and food)', () => api('/hospitality', {action: 'host', kind: 'dinner', guests: [p.id], honored: p.id}));
        if (partners.has(p.id)) actionButton(panel, 'Propose marriage to ' + p.name, () => api('/dynastic', {action: 'propose', other: p.id, gold: 0}), {confirmText: 'They accept once their trust in you reaches 60 (now ' + (p.trust ?? 0) + '). Propose now?'});
      } else panel.append(el('p', {className: 'ioNote', textContent: !p.present ? p.name + ' is away from home right now.' : 'Travel here to meet ' + p.name + ' in person.'}));
    } else {
      const b = ref, note = el('p', {className: 'ioNote'});
      panel.append(el('h4', {textContent: b.name}), note);
      const here = v.present && !venue;
      if (b.placeId && VENUES.includes(b.kind)) {
        note.textContent = (b.kind === 'tavern' ? 'Meals, a bed and the people of ' + view.place.name + '. Conversations happen inside.' : 'Books and scholars. Study and patronage are on the Guilds page.') + (here ? ' Going in takes the rest of the day and a little food.' : ' Travel to ' + view.place.name + ' first.');
        if (here && ex?.encounter) panel.append(el('p', {className: 'ioTownAway', textContent: 'Answer ' + ex.encounter.name + ' (above) before going anywhere.'}));
        else if (here) actionButton(panel, 'Go into ' + b.name, () => api('/personal-travel', {destination: b.placeId}));
      } else if (b.site) {
        note.textContent = 'A property site in ' + view.place.name + '. Properties are bought, worked and defended from the Campaigns page.';
        panel.append(nav('Open Campaigns', 'Campaigns'));
      } else if (b.kind === 'market') {
        const m = view.region.market;
        note.textContent = m ? 'Stock in ' + view.region.name + ': ' + Object.entries(m).map(([k, q]) => k + ' ' + q).join(', ') + '.' : 'You can trade only in your own region.';
        if (v.present) { actionButton(panel, 'Buy 5 food', () => api('/trade', {good: 'food', count: 5, buy: true})); actionButton(panel, 'Sell 5 food', () => api('/trade', {good: 'food', count: 5, buy: false})); }
        panel.append(nav('Open the full market', 'Market'));
      } else if (b.kind === 'hall' || b.kind === 'keep') {
        note.textContent = view.region.ruler ? view.region.name + ' is ruled by ' + view.region.ruler + '. Fealty, petitions and offices are handled at court.' : 'No ruler sits here.';
        panel.append(nav('Go to Fealty', 'Fealty'));
      } else if (b.kind === 'chapel') { note.textContent = 'A place of worship. Faith, rites and sacred study are on the Beliefs page.'; panel.append(nav('Go to Beliefs', 'Beliefs')); }
    }
    for (const x of list.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x.dataset.id === ref.id));
    scene()?.events.emit('io-select', selected, fromList);
  }

  async function renderGear() {
    root.querySelector('.ioGear')?.remove();
    const box = el('div', {className: 'ioGear ioCard'}); head.after(box);
    box.append(el('h4', {textContent: 'Your equipment'}));
    let gear;
    try { gear = (await api('/state')).gear; } catch (e) { box.append(el('p', {className: 'ioTownError', textContent: e.message})); return; }
    const slots = Object.entries(gear?.slots ?? {});
    box.append(el('p', {className: 'ioNote', textContent: slots.length ? 'Equipped: ' + slots.map(([s, n]) => s + ' \u2014 ' + (n ?? 'nothing')).join('; ') + '. Equipped items add their bonus to the matching skill and wear down with use.' : 'Nothing equipped. Equipped items add a bonus to one skill and wear down with use.'}));
    if (!gear?.items?.length) box.append(el('p', {className: 'ioNote', textContent: gear?.legacy ? 'You have ' + gear.legacy + ' older possessions that will appear here once you equip one from Life.' : 'You own no equipment yet. Crafting (Guilds) and some missions grant items.'}));
    const grid = el('div', {className: 'ioGearGrid'}); box.append(grid);
    for (const it of gear?.items ?? []) {
      const [sheet, idx] = iconFor(it.type), icon = el('span', {className: 'ioGearIcon'}); icon.setAttribute('aria-hidden', 'true');
      icon.style.backgroundImage = 'url(' + SHEETS[sheet] + ')'; icon.style.backgroundPosition = -(idx % 12) * 32 + 'px ' + -Math.floor(idx / 12) * 32 + 'px';
      const row = el('div', {className: 'ioGearItem' + (it.equipped ? ' on' : '')}, icon, el('span', {textContent: it.label + (it.slot ? ' (' + it.slot + (it.bonus ? ', +' + it.bonus + ' ' + (it.skill ?? '') : '') + ')' : '') + (it.durability != null ? ' \u00b7 condition ' + it.durability : '') + (it.equipped ? ' \u00b7 equipped' : '')}));
      if (!it.equipped && it.usable) actionButton(row, 'Equip', async () => { await api('/equip', {item: it.id}); await renderGear(); });
      else if (!it.equipped) row.append(el('em', {textContent: it.needs ? ' needs an active ' + it.needs + ' profession' : it.durability === 0 ? ' worn out' : ' cannot be equipped'}));
      grid.append(row);
    }
  }
  const iconFor = type => {
    const k = [[/blade|sword/, 'combat'], [/shield/, 'shield'], [/herbal|medical/, 'potion'], [/book|manuscript|grimoire|ledger|cipher|chart|scroll/, 'book'], [/farm/, 'farm'], [/hammer|tools|compass|staff/, 'tool'], [/riding/, 'riding'], [/seal|stone|relic/, 'key'], [/token/, 'keepsake']].find(([re]) => re.test(type));
    return ITEM_ICONS[k?.[1] ?? 'chest'];
  };

  // --- Phaser scenes ------------------------------------------------------------------------------
  const scene = () => game?.scene.getScene(mode());
  function show() {
    const target = mode(), other = target === 'town' ? 'interior' : 'town';
    if (game.scene.isActive(other)) { const cam = game.scene.getScene(other).cameras.main; cam.fadeOut(260, 0, 0, 0); cam.once('camerafadeoutcomplete', () => { game.scene.stop(other); game.scene.start(target); }); }
    else if (game.scene.isActive(target)) game.scene.getScene(target).scene.restart();
    else game.scene.start(target);
  }

  function addPerson(s, p, cell, frame) {
    const spr = s.add.sprite(cell[0] * TILE + TILE / 2, cell[1] * TILE + TILE - 2, 'dungeon', frame ?? frameFor(p)).setOrigin(.5, 1).setTint(tintFor(p.id)).setDepth(cell[1] * TILE);
    spr.setInteractive({hitArea: new PH.Geom.Rectangle(-4, -4, TILE + 8, TILE + 8), hitAreaCallback: PH.Geom.Rectangle.Contains, useHandCursor: true});
    return spr;
  }
  // Text is drawn large and smoothed, then scaled into the pixel-art world, so it stays legible at any zoom.
  function label(s, x, y, text, wrap) {
    const t = s.add.text(x, y, text, {fontFamily: 'Georgia, serif', fontSize: '40px', color: '#fff4dc', stroke: '#1a120a', strokeThickness: 10, align: 'center', ...(wrap ? {wordWrap: {width: wrap * 4}} : {})}).setOrigin(.5, 0).setScale(.3).setDepth(1.5e5);
    return t;
  }
  function selectionMarker(s) {
    const g = s.add.graphics().setDepth(2e5);
    s.events.on('io-select', (sel, fromList) => {
      g.clear(); s.__follow = null; const obj = s.__objects?.get(sel.id); if (!obj) return;
      g.lineStyle(1.5, 0xffe08a, 1);
      if (obj.footprint) { const f = obj.footprint; g.setPosition(0, 0).strokeRect(f.tx * TILE - 1, f.ty * TILE - 1, f.tw * TILE + 2, f.th * TILE + 2); if (fromList) s.cameras.main.pan((f.tx + f.tw / 2) * TILE, (f.ty + f.th / 2) * TILE, 300); }
      else { g.strokeEllipse(0, 0, 14, 6); s.__follow = obj; if (fromList) s.cameras.main.pan(obj.x, obj.y, 300); }
    });
    s.events.on('update', () => { if (s.__follow?.active) g.setPosition(s.__follow.x, s.__follow.y); });
  }

  function buildTown(s) {
    const me = ctx.state?.actor, v = view.viewer;
    s.__objects = new Map(); s.__follow = null;
    const W = map.cols * TILE, H = map.rows * TILE;
    const layer = data => { const m = s.make.tilemap({data, tileWidth: TILE, tileHeight: TILE}); return m.createLayer(0, m.addTilesetImage('town', 'town', TILE, TILE), 0, 0); };
    layer(map.ground); layer(map.deco);
    if (map.season === 'winter') s.add.rectangle(0, 0, W, H, 0xffffff, .28).setOrigin(0).setDepth(1);
    for (const t of map.trees) t.frames.forEach((f, k) => s.add.image(t.x * TILE + TILE / 2, (t.y - (t.frames.length - 1 - k)) * TILE + TILE, 'town', f).setOrigin(.5, 1).setDepth(t.y * TILE + 2 + k));
    for (const b of map.buildings) {
      if (['tavern', 'smithy', 'house'].includes(b.kind) && (b.kind !== 'house' || rng('smoke:' + b.id)() < .4)) chimneySmoke(s, (b.tx + Math.floor(b.tw / 2)) * TILE + 8, b.ty * TILE + 2);
      if (!b.interactive) continue;
      const zone = s.add.zone(b.tx * TILE, b.ty * TILE, b.tw * TILE, b.th * TILE).setOrigin(0).setInteractive({useHandCursor: true});
      zone.footprint = b; s.__objects.set(b.id, zone);
      zone.on('pointerup', () => { if (rig.dragging) return; select('building', b); goTo(b.door); });
      label(s, (b.tx + b.tw / 2) * TILE, (b.ty + b.th) * TILE + 1, b.name);
    }
    const doors = map.buildings.filter(b => b.kind !== 'well').map(b => [b.door[0], Math.min(map.rows - 1, b.door[1])]);
    for (const p of view.people.filter(p => p.present && p.id !== me?.id).slice(0, 40)) {
      const r = rng('walk:' + p.id + ':' + view.day), a = doors[Math.floor(r() * doors.length)], z = doors[Math.floor(r() * doors.length)];
      const cells = walkPath(map, a, z) ?? [a];
      const spr = addPerson(s, p, cells[0]); s.__objects.set(p.id, spr);
      spr.on('pointerup', () => { if (!rig.dragging) select('person', p); });
      walker(s, spr, cells, {speed: 14 + r() * 12});
    }
    let avatar = null, avatarWalk = null, avatarCell = null;
    if (v.present && me) {
      avatarCell = [...map.spawn];
      avatar = addPerson(s, me, avatarCell, frameFor(me)).clearTint();
      const arrow = s.add.triangle(0, 0, 0, 0, 6, 0, 3, 4, 0xffe08a).setOrigin(0).setDepth(3e5);
      s.events.on('update', () => arrow.setPosition(avatar.x - 3, avatar.y - TILE - 6));
      const enc = ex?.encounter;
      if (enc) {
        const who = addPerson(s, {id: enc.contact}, [avatarCell[0] + (map.blocked[avatarCell[1]][avatarCell[0] + 1] ? -1 : 1), avatarCell[1]]).setFlipX(true); s.__objects.set(enc.contact, who);
        label(s, who.x, who.y - TILE - 12, '!');
        who.on('pointerup', () => { head.querySelector('.ioTownEncounter')?.scrollIntoView({block: 'nearest'}); head.querySelector('.ioTownEncounter button')?.focus(); });
      }
    }
    function goTo(cell, then) {
      if (!avatar) return then?.();
      const path = walkPath(map, avatarCell, cell);
      if (!path) return then?.();
      avatarWalk?.stop(); avatarWalk = walker(s, avatar, path, {speed: 48, loop: false, onArrive: () => then?.()});
      avatarCell = cell;
    }
    s.input.on('pointerup', (p, over) => { if (rig.dragging || over.length || !avatar) return; const c = [Math.floor(p.worldX / TILE), Math.floor(p.worldY / TILE)]; if (!map.blocked[c[1]]?.[c[0]]) goTo(c); });
    const rig = cameraRig(s, stage, {width: W, height: H, onKey: e => {
      if (!avatar) return false;
      const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1]}[e.key];
      if (d) { const c = [avatarCell[0] + d[0], avatarCell[1] + d[1]]; if (c[0] >= 0 && c[1] >= 0 && c[0] < map.cols && c[1] < map.rows && !map.blocked[c[1]][c[0]]) { goTo(c); s.cameras.main.pan(c[0] * TILE, c[1] * TILE, 150); } return true; }
      if (e.key === 'Enter') { const b = map.buildings.filter(b => b.interactive).sort((x, y) => dist(x.door, avatarCell) - dist(y.door, avatarCell))[0]; if (b && dist(b.door, avatarCell) <= 3) select('building', b); return true; }
      return false;
    }});
    rig.fit(); s.cameras.main.centerOn(...(avatar ? [avatar.x, avatar.y] : [map.centre[0] * TILE, map.centre[1] * TILE]));
    selectionMarker(s);
    weather(s, weatherKind());
    s.cameras.main.fadeIn(260, 0, 0, 0);
  }
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  const weatherKind = () => { const w = String(view.region.weather ?? '') + ' ' + String(view.region.season ?? ''); return /snow|blizzard|winter/i.test(w) ? 'snow' : /rain|storm|wet/i.test(w) ? 'rain' : null; };

  function buildInterior(s) {
    s.__objects = new Map(); s.__follow = null; s.cameras.main.setBackgroundColor('#1b130d');
    const W = room.cols * TILE, H = room.rows * TILE;
    const layer = data => { const m = s.make.tilemap({data, tileWidth: TILE, tileHeight: TILE}); return m.createLayer(0, m.addTilesetImage('dungeon', 'dungeon', TILE, TILE), 0, 0); };
    layer(room.floor); layer(room.deco);
    if (room.hearth) hearthFire(s, room.hearth[0] * TILE + 8, room.hearth[1] * TILE + 12);
    const patrons = ex.contacts ?? [];
    patrons.forEach((c, i) => {
      const seat = room.seats[i % room.seats.length], spr = addPerson(s, c, seat); s.__objects.set(c.id, spr);
      spr.on('pointerup', () => select('patron', c));
      s.tweens.add({targets: spr, y: spr.y - 1, duration: 500 + (i % 5) * 90, yoyo: true, repeat: -1, delay: i * 70});
    });
    if (!patrons.length) label(s, W / 2, H / 2 - 6, 'The room is quiet. Nobody you could speak with is here.', W - 40);
    const me = ctx.state?.actor;
    if (me) { const a = addPerson(s, me, room.door, frameFor(me)).clearTint(); s.tweens.add({targets: a, y: a.y - 3 * TILE, duration: 700}); }
    const exit = s.add.zone(room.door[0] * TILE - 8, room.door[1] * TILE, TILE * 2, TILE).setOrigin(0).setInteractive({useHandCursor: true}); exit.footprint = {tx: room.door[0], ty: room.door[1], tw: 1, th: 1};
    s.__objects.set('exit', exit); exit.on('pointerup', () => select('exit', {id: 'exit'}));
    const fitZoom = Math.min(stage.clientWidth / W, stage.clientHeight / H);
    const rig = cameraRig(s, stage, {width: W, height: H, minZoom: fitZoom});
    rig.cam.setZoom(fitZoom); rig.cam.centerOn(W / 2, H / 2);
    selectionMarker(s);
    s.cameras.main.fadeIn(320, 0, 0, 0);
    panel.replaceChildren(el('h4', {textContent: 'Inside ' + venue.name}));
    if (venue.type === 'tavern') { actionButton(panel, 'Buy a meal (3 gold)', () => api('/venue', {action: 'meal'})); actionButton(panel, 'Take a room for the night (5 gold)', () => api('/venue', {action: 'lodging'})); }
    else { actionButton(panel, 'Research in the stacks (2 gold)', () => api('/venue', {action: 'research'})); panel.append(nav('Patronage and scholars (Guilds)', 'Guilds & contracts')); }
    actionButton(panel, 'Step back out into ' + view.place.name, () => api('/personal-travel', {destination: view.place.id}));
  }

  async function initGame() {
    const Phaser = PH = await loadPhaser();
    class Boot extends Phaser.Scene { constructor() { super('boot'); } preload() { loadSheets(this, {town: SHEETS.town, dungeon: SHEETS.dungeon}); } create() { this.scene.start(mode()); } }
    class Town extends Phaser.Scene { constructor() { super('town'); } create() { buildTown(this); } }
    class Interior extends Phaser.Scene { constructor() { super('interior'); } create() { buildInterior(this); } }
    game = await createGame(stage, [Boot, Town, Interior]);
    metrics(game, started);
  }

  try { await load(); } catch (e) { panel.textContent = 'This settlement cannot be shown: ' + e.message; throw e; }
  try { await initGame(); }
  catch (e) { stage.remove(); head.after(el('p', {className: 'ioNote', textContent: 'Graphics are unavailable on this device, so the settlement is listed below instead.'})); globalThis.__ioSettlementMetrics = {renderer: 'fallback'}; console.warn('settlement renderer unavailable', e); }
  if (destroyed) self.destroy();
  return self;
}
