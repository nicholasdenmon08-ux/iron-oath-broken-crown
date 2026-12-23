// DELMONT-PLAYABLE-70 (DEV ONLY, PROVISIONAL): playable Three.js vertical slice connecting
// verified CC0/G6 GLBs (/dev/slice/models) to real authoritative server routes (/state, /wardrobe,
// /settlement, /tavern-conversation, /recruit, /service, /society). Zero standees, zero fake state.
import {
  PLACE_ID, MODELS, ANCHORS,
  createSliceState, setTavernSchedule, stepMovement, toggleMount, enterTavern, exitTavern,
  enterGreatHall, exitGreatHall, bindCompanion, nearbyInteraction, selectAnimationClip, objectivesOf, cinematicLoopOf,
} from './delmont-core.js';
import {resolveCharacterAppearance, applyAppearanceToRig} from './character-appearance.js';
import {adaptLivingScene, presentHouseholdInZone, describeNpcActionAvailability} from './living-scene-adapter.js';
import {
  resolveSceneAssetId, applyModularEquipmentToRig, applyRiderPoseToRig,
  applyCinematicMaterials, configureCinematicLighting, applySceneLods,
} from './asset-integration.js';
import {
  CAMERA_COMPOSITIONS, assembleSettlementScene, detectRuntimeEnvironment, createAdaptiveQualityGovernor,
} from './scene-assembler.js';

const $ = id => document.getElementById(id);
const token = localStorage.getItem('io.token') || localStorage.getItem('token') || localStorage.getItem('ironToken') || '';
const IS_PREVIEW_ROUTE = location.pathname.startsWith('/preview/delmont-3d/');
const SLICE_BASE = IS_PREVIEW_ROUTE ? '/preview/delmont-3d' : '/dev/slice';
const SCENE_CONTEXT = IS_PREVIEW_ROUTE ? 'preview' : 'private-dev';
const DEVICE_TIER = (innerWidth <= 899 || /Mobi|Android|iPhone/i.test(navigator.userAgent)) ? 'mobile' : 'standard';

async function api(path, body) {
  const headers = token ? {Authorization: 'Bearer ' + token} : {};
  const init = body === undefined
    ? {method: 'GET', headers}
    : {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'}, body: JSON.stringify(body)};
  const r = await fetch(path, init);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}

function toast(msg) {
  const el = $('statusToast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 4500);
}

const st = createSliceState();
let liveState = null, liveWardrobe = null, liveSettlement = null, liveTravelScene = null, liveExploration = null;
let livingAdapted = adaptLivingScene({hour: st.hour});
let appearance = resolveCharacterAppearance({});
let camMode = 'third', camYawOffset = 0, camPitch = 0.28, camZoomOffset = 0;
let knightRigRef = null;
let knightExtAttachments = null;
let encounterDrawerOpen = false;
const MOOD_PRESETS = [
  {id: 'day', label: 'Day', hour: 12, zenith: 0x3b5878, horizon: 0x7d92a6},
  {id: 'dusk', label: 'Dusk', hour: 18.5, zenith: 0x26354d, horizon: 0xc28a62},
  {id: 'night', label: 'Night', hour: 23, zenith: 0x0d1524, horizon: 0x26344a},
  {id: 'dawn', label: 'Dawn', hour: 6.5, zenith: 0x314a6a, horizon: 0xd9a77c},
];
let moodIdx = 0;
let applyMoodFn = null;
const keys = {forward: false, back: false, left: false, right: false, sprint: false};
const prefersReducedMotion = () => matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;

function renderObjectives() {
  const ul = $('objList');
  ul.replaceChildren();
  for (const o of cinematicLoopOf(st)) {
    const li = document.createElement('li');
    li.className = o.done ? 'done' : '';
    li.textContent = (o.done ? '\u2713 ' : '\u25cb ') + o.label;
    ul.append(li);
  }
  const zoneTitle = st.zone === 'tavern'
    ? 'Delmont Tavern Interior'
    : st.zone === 'great_hall'
      ? 'Castle Delmont Great Hall'
      : (st.milestones.enteredGate ? 'Castle Delmont Courtyard' : 'Westmark Forest Road');
  $('zoneBadge').textContent = zoneTitle;
  if ($('gearChip')) $('gearChip').textContent = `${appearance.houseLabel} · ${appearance.rankLabel} · ${appearance.equipped.count} worn`;
  if ($('camBtn')) $('camBtn').textContent = camMode === 'first' ? 'Camera: 1st (V)' : 'Camera: 3rd (V)';
  const near = nearbyInteraction(st);
  const act = $('actBtn');
  if (near) { act.disabled = false; act.textContent = near.label + ' (E)'; }
  else { act.disabled = true; act.textContent = st.zone === 'tavern' ? 'Approach NPC or door' : st.zone === 'great_hall' ? 'Approach steward or exit door' : 'Ride forest road through Castle Delmont gates'; }
  $('mountBtn').textContent = st.horse.mounted ? 'Dismount (M)' : 'Mount (M)';
  $('mountBtn').disabled = st.zone !== 'exterior';
}

function refreshAppearance() {
  appearance = resolveCharacterAppearance({actor: liveState?.actor ?? null, wardrobe: liveWardrobe, mounted: st.horse.mounted});
  if (knightRigRef?.mesh) {
    applyAppearanceToRig(knightRigRef.mesh, appearance);
    const gait = st.horse.mounted ? 'mounted' : (st.player.moving ? (keys.sprint ? 'run' : 'walk') : 'idle');
    applyModularEquipmentToRig(knightRigRef.mesh, appearance, {
      gait,
      hasWardrobeSync: Boolean(liveWardrobe),
      externalAttachments: knightExtAttachments,
    });
    applyCinematicMaterials(knightRigRef.mesh, {kind: 'character', tier: DEVICE_TIER});
  }
}

async function syncServer() {
  if (!token) {
    $('actorBadge').textContent = 'Sign in on / first to persist consequences';
    return;
  }
  try {
    [liveState, liveWardrobe, liveSettlement, liveTravelScene, liveExploration] = await Promise.all([
      api('/state'),
      api('/wardrobe'),
      api('/settlement?place=' + encodeURIComponent(PLACE_ID)).catch(() => null),
      api('/travel/scene').catch(() => null),
      api('/exploration').catch(() => null),
    ]);
    const a = liveState.actor;
    $('actorBadge').textContent = `${a.name} · ${a.gold}g · ${a.soldiers} troops · Day ${liveState.day}`;
    if ((liveWardrobe?.owned ?? []).some(o => o.worn)) st.milestones.equipped = true;
    const srvEnc = liveExploration?.encounter ?? null;
    st.roadEncounter = srvEnc?.contact && srvEnc?.name
      ? {contact: srvEnc.contact, name: srvEnc.name, kind: srvEnc.kind, place: srvEnc.place, x: ANCHORS.roadEncounter.x, z: ANCHORS.roadEncounter.z}
      : null;
    livingAdapted = adaptLivingScene({travelScene: liveTravelScene, settlement: liveSettlement, hour: liveSettlement?.life?.hour ?? st.hour});
    refreshAppearance();
    const people = (liveSettlement?.people ?? liveState.localContacts ?? [])
      .filter(p => p && p.id && p.id !== a.id && p.id !== 'rowan' && p.kind !== 'player' && !p.requiresConsent && !p.isMinor && (p.age == null || p.age >= 18) && p.present !== false && p.talk?.allowed !== false);
    const srvTavern = liveSettlement?.tavern ?? null;
    const keeperId = srvTavern?.keeper?.id ?? people[0]?.id ?? null;
    setTavernSchedule(st, {
      hour: liveSettlement?.life?.hour ?? st.hour,
      open: srvTavern ? srvTavern.open : undefined,
      closedReason: srvTavern?.closedReason ?? null,
      keeperId,
    });
    const ordered = [...people].sort((x, y) => Number(y.id === keeperId) - Number(x.id === keeperId)).slice(0, ANCHORS.tavernNpcSpots.length);
    const lateById = new Map((srvTavern?.lateNight?.patrons ?? []).map(lp => [lp.id, lp]));
    if (!st.npcs.length) {
      st.npcs = ordered.map((p, i) => ({
        id: p.id, name: p.name,
        role: p.id === keeperId ? (srvTavern?.keeper?.role ?? 'Innkeeper') : (lateById.get(p.id)?.role || p.role || p.occupation || p.professions?.[0] || 'Townsfolk'),
        isKeeper: p.id === keeperId,
        lateNight: lateById.get(p.id) ?? null,
        x: ANCHORS.tavernNpcSpots[i].x, z: ANCHORS.tavernNpcSpots[i].z, yaw: 0,
        talked: false, recruited: false,
      }));
    } else {
      for (const n of st.npcs) n.lateNight = lateById.get(n.id) ?? null;
    }
    renderObjectives();
  } catch (e) {
    $('actorBadge').textContent = 'Server sync failed: ' + e.message;
  }
}

function closeDrawer() { $('drawer').hidden = true; st.activeNpcId = null; encounterDrawerOpen = false; }

function openMapDrawer() {
  const box = $('drawer');
  box.replaceChildren();
  const h = document.createElement('h3'); h.textContent = 'Realm Map Overlay (Position Preserved)'; box.append(h);
  const pos = document.createElement('p');
  pos.textContent = `Castle Delmont · Zone: ${st.zone} · Coords: (${st.player.x.toFixed(1)}, ${st.player.z.toFixed(1)}) · ${st.horse.mounted ? 'Mounted' : 'On foot'}`;
  const note = document.createElement('p');
  note.textContent = 'Closing the map returns you to the exact same position and scene state. Use Leave Town to return to the World Atlas for onward travel.';
  const close = document.createElement('button'); close.className = 'dlBtn primary'; close.textContent = 'Close Map · Resume Here'; close.onclick = closeDrawer;
  const leave = document.createElement('button'); leave.className = 'dlBtn'; leave.textContent = 'Leave Town to World Atlas'; leave.onclick = leaveTownToAtlas;
  box.append(pos, note, close, leave);
  box.hidden = false;
}

async function leaveTownToAtlas() {
  if (token) {
    await api('/personal-travel', {destination: PLACE_ID}).catch(() => {});
  }
  location.assign('/');
}

function openWardrobeDrawer() {
  const box = $('drawer');
  box.replaceChildren();
  const h = document.createElement('h3'); h.textContent = 'Wardrobe (authoritative /wardrobe)'; box.append(h);
  const close = document.createElement('button'); close.className = 'dlBtn'; close.textContent = 'Close'; close.onclick = closeDrawer; box.append(close);
  if (!liveWardrobe) {
    const p = document.createElement('p'); p.textContent = 'Sign in on / to equip items.'; box.append(p);
    box.hidden = false; return;
  }
  const meta = document.createElement('p');
  meta.textContent = `Gold: ${liveWardrobe.gold}g · Carry weight: ${liveWardrobe.weight}/${liveWardrobe.limit}`;
  box.append(meta);
  for (const item of (liveWardrobe.catalogue ?? []).slice(0, 10)) {
    const owned = (liveWardrobe.owned ?? []).find(o => o.type === item.type);
    const row = document.createElement('div'); row.className = 'dlRow';
    const info = document.createElement('span');
    info.textContent = `${item.name} (${item.price}g, wt ${item.weight})`;
    const btn = document.createElement('button'); btn.className = 'dlBtn';
    if (owned?.worn) {
      btn.textContent = 'Remove';
      btn.onclick = async () => { try { await api('/wardrobe', {action: 'remove', slot: item.slot}); await syncServer(); openWardrobeDrawer(); toast(`Removed ${item.name}`); } catch (e) { toast(e.message); } };
    } else if (owned) {
      btn.textContent = 'Wear';
      btn.onclick = async () => { try { await api('/wardrobe', {action: 'wear', item: owned.id}); st.milestones.equipped = true; await syncServer(); openWardrobeDrawer(); toast(`Equipped ${item.name}`); } catch (e) { toast(e.message); } };
    } else {
      btn.textContent = `Buy (${item.price}g)`;
      btn.disabled = (liveWardrobe.gold ?? 0) < item.price || !liveWardrobe.market;
      btn.onclick = async () => { try { await api('/wardrobe', {action: 'buy', type: item.type}); await syncServer(); openWardrobeDrawer(); toast(`Bought ${item.name}`); } catch (e) { toast(e.message); } };
    }
    row.append(info, btn);
    box.append(row);
  }
  box.hidden = false;
}

async function openNpcDrawer(npc) {
  st.activeNpcId = npc.id;
  const box = $('drawer');
  box.replaceChildren();
  const h = document.createElement('h3'); h.textContent = `${npc.name} (${npc.role})`; box.append(h);
  const close = document.createElement('button'); close.className = 'dlBtn'; close.textContent = 'Close'; close.onclick = closeDrawer; box.append(close);

  const talkArea = document.createElement('div');
  const talkBtn = document.createElement('button'); talkBtn.className = 'dlBtn primary';
  talkBtn.textContent = npc.isKeeper ? 'Speak & Ask for Rumors (/tavern-conversation)' : 'Speak (/tavern-conversation)';
  talkBtn.onclick = async () => {
    talkBtn.disabled = true;
    try {
      const r = await api('/tavern-conversation', {other: npc.id});
      st.milestones.spokeNpc = true; npc.talked = true;
      const res = r.result ?? {};
      const lines = [];
      if (res.access?.address) lines.push(`${res.name ?? npc.name} greets you as "${res.access.address}" (${res.access.tier ?? 'courteous'}).`);
      if (res.access?.reason) lines.push(res.access.reason);
      for (const n of (res.news ?? []).slice(0, 2)) lines.push(typeof n === 'string' ? n : (n.text ?? n.summary ?? JSON.stringify(n)));
      if (!lines.length) lines.push(`${res.name ?? npc.name} exchanges news with you by the hearth (Day ${res.day ?? liveState?.day ?? ''}).`);
      talkArea.replaceChildren();
      for (const l of lines) { const q = document.createElement('p'); q.className = 'dlQuote'; q.textContent = l; talkArea.append(q); }
      await syncServer(); renderObjectives();
    } catch (e) { toast(e.message); }
    finally { talkBtn.disabled = false; }
  };

  if (npc.isKeeper) {
    const mealBtn = document.createElement('button'); mealBtn.className = 'dlBtn'; mealBtn.textContent = 'Buy Meal & Ale (3g · /venue)';
    mealBtn.onclick = async () => {
      mealBtn.disabled = true;
      try { await api('/venue', {action: 'meal'}); await syncServer(); toast('Bought a hot meal and ale (+5 food).'); }
      catch (e) { toast(e.message); }
      finally { mealBtn.disabled = false; }
    };
    const roomBtn = document.createElement('button'); roomBtn.className = 'dlBtn'; roomBtn.textContent = 'Take Lodging (5g · /venue)';
    roomBtn.onclick = async () => {
      roomBtn.disabled = true;
      try { await api('/venue', {action: 'lodging'}); await syncServer(); toast('Booked a room for the night (+5 health).'); }
      catch (e) { toast(e.message); }
      finally { roomBtn.disabled = false; }
    };
    const tradeBtn = document.createElement('button'); tradeBtn.className = 'dlBtn'; tradeBtn.textContent = 'Trade Goods (/trade)';
    tradeBtn.onclick = () => openTradeDrawer();
    box.append(mealBtn, roomBtn, tradeBtn);
  }

  const recBtn = document.createElement('button'); recBtn.className = 'dlBtn';
  const pendingReq = (liveState?.service?.requests ?? []).some(([fid]) => fid === npc.id);
  recBtn.textContent = pendingReq ? 'Accept into Service (/service)' : 'Recruit Retainer / Levy (/recruit)';
  recBtn.onclick = async () => {
    recBtn.disabled = true;
    try {
      if (pendingReq) await api('/service', {action: 'accept', other: npc.id});
      else await api('/recruit', {type: 'levy', count: 1});
      bindCompanion(st, npc);
      await syncServer();
      renderObjectives();
      toast(`${npc.name} joined your retinue (persisted on server)! Leave the tavern together.`);
      closeDrawer();
    } catch (e) { toast(e.message); }
    finally { recBtn.disabled = false; }
  };

  if (npc.lateNight) {
    const ln = npc.lateNight;
    const storyP = document.createElement('p'); storyP.className = 'dlQuote';
    storyP.textContent = `${ln.story.sourceLabel}: ${ln.story.text}`;
    box.append(storyP);
    const offerBtn = document.createElement('button'); offerBtn.className = 'dlBtn';
    offerBtn.textContent = ln.offer.claimed ? 'Late-Night Offer Settled' : ln.offer.label;
    offerBtn.disabled = ln.offer.claimed || !!ln.offer.prerequisite;
    offerBtn.onclick = async () => {
      offerBtn.disabled = true;
      try {
        const res = await api('/tavern-midnight', {patronId: npc.id, action: ln.offer.kind});
        await syncServer();
        toast(res.result?.title ? `Unlocked mission: ${res.result.title}` : 'Late-night arrangement settled.');
        closeDrawer();
      } catch (e) { toast(e.message); offerBtn.disabled = false; }
    };
    box.append(offerBtn);
  }

  box.append(talkBtn, talkArea, recBtn);
  box.hidden = false;
}

async function openLocationDrawer(loc) {
  const box = $('drawer');
  box.replaceChildren();
  const h = document.createElement('h3'); h.textContent = `${loc.name} (${loc.kind})`; box.append(h);
  const close = document.createElement('button'); close.className = 'dlBtn'; close.textContent = 'Close'; close.onclick = closeDrawer; box.append(close);
  const info = document.createElement('p');
  info.textContent = loc.hours ? `Open ${loc.hours.label} · Authoritative duty & encounters` : 'Unstaffed site · Always accessible for solo discovery';
  box.append(info);
  const actBtn = document.createElement('button'); actBtn.className = 'dlBtn primary';
  actBtn.textContent = loc.kind === 'abandoned' ? `Search & Explore ${loc.name} (/location-encounter)` : `Check ${loc.name} Opportunity (/location-encounter)`;
  actBtn.onclick = async () => {
    actBtn.disabled = true;
    try {
      const res = await api('/location-encounter', {place: PLACE_ID, building: loc.id, kind: loc.kind, name: loc.name});
      await syncServer();
      const r = res.result ?? {};
      const q = document.createElement('p'); q.className = 'dlQuote';
      q.textContent = r.title ? `Unlocked commission: ${r.title}` : (r.story?.text ?? 'Discovery logged in your journal.');
      box.append(q);
      toast(r.title ? `Commission unlocked: ${r.title}` : `Completed ${loc.name} encounter!`);
    } catch (e) { toast(e.message); actBtn.disabled = false; }
  };
  box.append(actBtn);
  box.hidden = false;
}

function openHouseholdDrawer(filterZone = null) {
  const box = $('drawer');
  box.replaceChildren();
  const h = document.createElement('h3');
  h.textContent = `${livingAdapted.here.name} — Household & Population`;
  box.append(h);
  const close = document.createElement('button'); close.className = 'dlBtn'; close.textContent = 'Close'; close.onclick = closeDrawer; box.append(close);
  if (livingAdapted.fixtureNotice) {
    const warn = document.createElement('p'); warn.className = 'dlQuote'; warn.textContent = livingAdapted.fixtureNotice; box.append(warn);
  }
  const pop = document.createElement('p');
  pop.textContent = `Population: ${livingAdapted.here.population ?? 'Unknown'} (${livingAdapted.here.trend}) · Companions: ${livingAdapted.companions.length} · Detached: ${livingAdapted.detached.length} · Equipment: ${appearance.summary}`;
  box.append(pop);
  const members = filterZone ? presentHouseholdInZone(livingAdapted, filterZone, st.hour) : livingAdapted.here.household;
  for (const m of members) {
    const row = document.createElement('div'); row.className = 'dlRow';
    const onDuty = m.present !== false && (!m.schedule || (st.hour >= m.schedule.start && st.hour < m.schedule.end));
    const info = document.createElement('span');
    info.textContent = `${m.displayName} (${m.role}) · ${onDuty ? 'On duty' : 'Off duty'} · ${m.schedule?.label ?? 'always'} · ${m.equipment.join(', ') || 'plain attire'}`;
    row.append(info);
    const acts = describeNpcActionAvailability(m, {gold: liveState?.actor?.gold ?? 0, trust: m.trust, hour: st.hour});
    for (const a of acts.slice(0, 2)) {
      const b = document.createElement('button'); b.className = 'dlBtn';
      b.textContent = a.label; b.disabled = !a.allowed;
      if (a.reason) b.title = a.reason;
      b.onclick = () => toast(a.allowed ? `${a.label} (${livingAdapted.source === 'fixture' ? 'fixture preview — live handoff pending' : 'authoritative'})` : a.reason);
      row.append(b);
    }
    box.append(row);
  }
  box.hidden = false;
}

function openTradeDrawer() {
  const box = $('drawer');
  box.replaceChildren();
  const h = document.createElement('h3'); h.textContent = 'Delmont Market Trade (authoritative /trade)'; box.append(h);
  const close = document.createElement('button'); close.className = 'dlBtn'; close.textContent = 'Close'; close.onclick = closeDrawer; box.append(close);
  if (!liveState?.actor) {
    const p = document.createElement('p'); p.textContent = 'Sign in on / to trade goods.'; box.append(p);
    box.hidden = false; return;
  }
  const market = liveState.region?.market ?? liveState.market ?? {};
  const inv = liveState.actor.inventory ?? {};
  const goods = Object.keys(market).length ? Object.keys(market) : ['grain', 'timber', 'iron', 'wool', 'salt'];
  const summary = document.createElement('p');
  summary.textContent = `Gold: ${liveState.actor.gold}g · Regional market (${liveState.region?.name ?? 'Westmark'})`;
  box.append(summary);
  for (const good of goods.slice(0, 8)) {
    const entry = market[good];
    const price = typeof entry === 'number' ? entry : (entry?.price ?? null);
    const held = inv[good] ?? 0;
    const row = document.createElement('div'); row.className = 'dlRow';
    const info = document.createElement('span');
    info.textContent = `${good}${price != null ? ` (${price}g)` : ''} · Held: ${held}`;
    const buyBtn = document.createElement('button'); buyBtn.className = 'dlBtn'; buyBtn.textContent = 'Buy 1';
    buyBtn.onclick = async () => {
      buyBtn.disabled = true;
      try { await api('/trade', {good, count: 1, buy: true}); st.milestones.traded = true; await syncServer(); openTradeDrawer(); toast(`Bought 1 ${good} (persisted).`); }
      catch (e) { toast(e.message); buyBtn.disabled = false; }
    };
    const sellBtn = document.createElement('button'); sellBtn.className = 'dlBtn'; sellBtn.textContent = 'Sell 1';
    sellBtn.disabled = held < 1;
    sellBtn.onclick = async () => {
      sellBtn.disabled = true;
      try { await api('/trade', {good, count: 1, buy: false}); st.milestones.traded = true; await syncServer(); openTradeDrawer(); toast(`Sold 1 ${good} (persisted).`); }
      catch (e) { toast(e.message); sellBtn.disabled = false; }
    };
    row.append(info, buyBtn, sellBtn);
    box.append(row);
  }
  box.hidden = false;
}

function openRoadEncounterDrawer(enc) {
  encounterDrawerOpen = true;
  const box = $('drawer');
  box.replaceChildren();
  const h = document.createElement('h3'); h.textContent = `Road Encounter: ${enc.name} (${enc.kind})`; box.append(h);
  const close = document.createElement('button'); close.className = 'dlBtn'; close.textContent = 'Close'; close.onclick = closeDrawer; box.append(close);
  const log = document.createElement('div');
  const listenBtn = document.createElement('button'); listenBtn.className = 'dlBtn primary'; listenBtn.textContent = 'Stop & Listen (/road-encounter)';
  const contBtn = document.createElement('button'); contBtn.className = 'dlBtn'; contBtn.textContent = 'Continue Along Road (/road-encounter)';
  const resolveWith = async choice => {
    listenBtn.disabled = contBtn.disabled = true;
    try {
      const r = await api('/road-encounter', {choice});
      const out = r.result ?? r;
      st.milestones.resolvedEncounter = true;
      st.roadEncounter = null;
      log.replaceChildren();
      for (const line of (out.dialogue ?? ['You continue along the Westmark road.'])) {
        const p = document.createElement('p'); p.className = 'dlQuote'; p.textContent = line; log.append(p);
      }
      await syncServer(); renderObjectives();
      toast(`Road encounter resolved (${choice}) and logged to your journal.`);
    } catch (e) { toast(e.message); listenBtn.disabled = contBtn.disabled = false; }
  };
  listenBtn.onclick = () => resolveWith('listen');
  contBtn.onclick = () => resolveWith('continue');
  box.append(listenBtn, contBtn, log);
  box.hidden = false;
}

async function triggerInteract() {
  const near = nearbyInteraction(st);
  if (!near) return;
  if (near.kind === 'road-encounter') {
    openRoadEncounterDrawer(near.encounter);
  } else if (near.kind === 'open-trade') {
    openTradeDrawer();
  } else if (near.kind === 'mount-horse' || near.kind === 'dismount-horse') {
    const r = toggleMount(st);
    refreshAppearance();
    toast(r.ok ? (r.mounted ? 'Mounted horse!' : 'Dismounted horse.') : r.reason);
    renderObjectives();
  } else if (near.kind === 'tavern-closed' || near.kind === 'location-closed') {
    toast(near.reason || `Closed at this hour.`);
  } else if (near.kind === 'inspect-location') {
    await openLocationDrawer(near.location);
  } else if (near.kind === 'enter-tavern') {
    const r = enterTavern(st);
    toast(r.ok ? 'Entered Delmont Tavern.' : r.reason);
    syncZoneVisibility(); renderObjectives();
  } else if (near.kind === 'enter-hall') {
    const r = enterGreatHall(st);
    toast(r.ok ? 'Entered Castle Delmont Great Hall.' : r.reason);
    syncZoneVisibility(); renderObjectives();
  } else if (near.kind === 'exit-hall') {
    const r = exitGreatHall(st);
    toast(r.ok ? 'Returned to Castle Delmont courtyard.' : r.reason);
    syncZoneVisibility(); renderObjectives();
  } else if (near.kind === 'hall-household') {
    openHouseholdDrawer('great_hall');
  } else if (near.kind === 'exit-tavern') {
    const r = exitTavern(st);
    toast(r.ok ? (st.companion ? `Left tavern with ${st.companion.name} following!` : 'Returned to Castle Delmont courtyard.') : r.reason);
    syncZoneVisibility(); renderObjectives();
  } else if (near.kind === 'talk-npc') {
    await openNpcDrawer(near.npc);
  }
}

// --- Three.js Scene (verified /vendor/three/ + /dev/slice/model/* GLBs only; zero standees) ---
let exteriorGroup = null, tavernGroup = null, hallGroup = null;
function syncZoneVisibility() {
  if (exteriorGroup) exteriorGroup.visible = st.zone === 'exterior';
  if (tavernGroup) tavernGroup.visible = st.zone === 'tavern';
  if (hallGroup) hallGroup.visible = st.zone === 'great_hall';
}

async function bootThree() {
  const [THREE, {GLTFLoader}, {clone: cloneSkeleton}, manifest] = await Promise.all([
    import('/vendor/three/three.module.js'),
    import('/vendor/three/addons/loaders/GLTFLoader.js'),
    import('/vendor/three/addons/utils/SkeletonUtils.js'),
    fetch(SLICE_BASE + '/models', token ? {headers: {Authorization: 'Bearer ' + token}} : {}).then(r => r.json()),
  ]);
  const byId = new Map((manifest.models ?? []).map(m => [m.id, m]));
  $('assetBadge').textContent = `${manifest.models?.length ?? 0} verified GLBs available`;

  const renderer = new THREE.WebGLRenderer({canvas: $('view'), antialias: DEVICE_TIER !== 'mobile'});
  renderer.setPixelRatio(Math.min(DEVICE_TIER === 'mobile' ? 1.5 : 2, devicePixelRatio || 1));
  renderer.setSize(innerWidth, innerHeight);

  const gl = renderer.getContext?.();
  const dbgExt = gl?.getExtension?.('WEBGL_debug_renderer_info');
  const rendererInfo = dbgExt ? gl.getParameter(dbgExt.UNMASKED_RENDERER_WEBGL) : (gl?.getParameter?.(gl.RENDERER) ?? '');
  const runtimeEnv = detectRuntimeEnvironment({
    rendererInfo,
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
  });
  const qualityGov = createAdaptiveQualityGovernor({initialTier: DEVICE_TIER, targetFps: 30, windowSize: 30, runtime: runtimeEnv});

  const assembly = assembleSettlementScene({
    realmKey: appearance.kingdom?.toLowerCase() || 'westmark',
    placeId: PLACE_ID,
    seed: 128,
    hour: st.hour,
    weather: liveTravelScene?.weather?.condition ?? 'clear',
    tier: DEVICE_TIER,
    livingScene: livingAdapted,
    settlement: liveSettlement,
    exploration: liveExploration,
    availableById: byId,
    context: SCENE_CONTEXT,
  });

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(assembly.lighting.skyHex);
  scene.fog = new THREE.FogExp2(assembly.lighting.fogHex, assembly.lighting.fogDensity);
  configureCinematicLighting(THREE, renderer, scene, {tier: DEVICE_TIER, zone: 'exterior'});

  const camera = new THREE.PerspectiveCamera(54, innerWidth / innerHeight, 0.1, 200);
  const hemiLight = new THREE.HemisphereLight(assembly.lighting.hemiSky, assembly.lighting.hemiGround, assembly.lighting.hemiIntensity);
  scene.add(hemiLight);
  const sun = new THREE.DirectionalLight(assembly.lighting.sunHex, assembly.lighting.sunIntensity);
  sun.position.set(...assembly.lighting.sunPos); sun.castShadow = DEVICE_TIER !== 'mobile';
  if (sun.shadow) { sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0005; }
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x698db5, 0.55);
  rim.position.set(-24, 18, -18); scene.add(rim);

  // Atmospheric gradient sky dome (replaces flat solid background with medieval zenith-to-horizon mist)
  const skyUniforms = {
    uZenith: {value: new THREE.Color(MOOD_PRESETS[0].zenith)},
    uHorizon: {value: new THREE.Color(MOOD_PRESETS[0].horizon)},
  };
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(165, 24, 14),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyUniforms,
      vertexShader: 'varying vec3 vW; void main(){ vW = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW,1.0); }',
      fragmentShader: 'uniform vec3 uZenith, uHorizon; varying vec3 vW; void main(){ float h = clamp(normalize(vW).y * 1.45, 0.0, 1.0); gl_FragColor = vec4(mix(uHorizon, uZenith, pow(h, 0.65)), 1.0); }',
    }),
  );
  scene.add(skyDome);

  exteriorGroup = new THREE.Group(); scene.add(exteriorGroup);
  tavernGroup = new THREE.Group(); tavernGroup.visible = false; scene.add(tavernGroup);
  hallGroup = new THREE.Group(); hallGroup.visible = false; scene.add(hallGroup);
  const groupForZone = z => (z === 'tavern' ? tavernGroup : z === 'great_hall' ? hallGroup : exteriorGroup);

  // Warm iron gatehouse braziers (contrasting warm firelight against cool steel-blue dusk shadows)
  const flickerLights = [];
  const flameCones = [];
  const brazierBowlGeo = new THREE.CylinderGeometry(0.36, 0.22, 0.42, 8);
  const brazierStandGeo = new THREE.CylinderGeometry(0.08, 0.14, 1.15, 6);
  const brazierIronMat = new THREE.MeshStandardMaterial({color: 0x262b33, metalness: 0.78, roughness: 0.42});
  const flameGeo = new THREE.ConeGeometry(0.24, 0.68, 6);
  const flameMat = new THREE.MeshBasicMaterial({color: 0xff9238});
  for (const [bx, bz] of [[-3.3, 12.1], [3.3, 12.1]]) {
    const stand = new THREE.Mesh(brazierStandGeo, brazierIronMat); stand.position.set(bx, 0.58, bz); exteriorGroup.add(stand);
    const bowl = new THREE.Mesh(brazierBowlGeo, brazierIronMat); bowl.position.set(bx, 1.24, bz); exteriorGroup.add(bowl);
    const flame = new THREE.Mesh(flameGeo, flameMat); flame.position.set(bx, 1.62, bz); exteriorGroup.add(flame); flameCones.push(flame);
    const bl = new THREE.PointLight(0xe88230, 14, 24, 1.5); bl.position.set(bx, 2.0, bz); exteriorGroup.add(bl); flickerLights.push({light: bl, base: 14});
  }

  // Diegetic antique-gold ground waypoint rings at key interactive targets (subtle, zero clutter)
  const ringMat = (col, op = 0.55) => new THREE.MeshBasicMaterial({color: col, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false});
  const addBeacon = (parent, x, z, r = 1.4, col = 0xcba964, op = 0.52) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.18, 28), ringMat(col, op));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.05, z); parent.add(m); return m;
  };
  const gateBeacon = addBeacon(exteriorGroup, 0, 10.2, 2.2, 0xcba964, 0.45);
  addBeacon(exteriorGroup, ANCHORS.tavernDoor.x, ANCHORS.tavernDoor.z, 1.35, 0xe89c4a, 0.55);
  addBeacon(exteriorGroup, ANCHORS.greatHallDoor.x, ANCHORS.greatHallDoor.z, 1.45, 0xcba964, 0.50);
  addBeacon(exteriorGroup, ANCHORS.smithyDoor.x, ANCHORS.smithyDoor.z, 1.25, 0xb8683a, 0.45);
  const encBeacon = addBeacon(exteriorGroup, ANCHORS.roadEncounter.x, ANCHORS.roadEncounter.z, 1.4, 0x6ea8c4, 0.65);

  // Procedural baked ground ambient-occlusion & forest canopy lightmap (zero extra network bytes; works on mobile)
  const bakeGroundAo = () => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = assembly.lighting.bakedAo.size;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#c8cfc2';
    ctx.fillRect(0, 0, cv.width, cv.height);
    // Dappled forest edge shading flanking the approach road
    const gL = ctx.createLinearGradient(0, 0, cv.width * 0.44, 0);
    gL.addColorStop(0, 'rgba(30,42,36,0.52)'); gL.addColorStop(1, 'rgba(30,42,36,0)');
    ctx.fillStyle = gL; ctx.fillRect(0, 0, cv.width * 0.44, cv.height);
    const gR = ctx.createLinearGradient(cv.width, 0, cv.width * 0.56, 0);
    gR.addColorStop(0, 'rgba(30,42,36,0.52)'); gR.addColorStop(1, 'rgba(30,42,36,0)');
    ctx.fillStyle = gR; ctx.fillRect(cv.width * 0.56, 0, cv.width * 0.44, cv.height);
    // Gatehouse arch contact occlusion band
    ctx.fillStyle = 'rgba(20,24,30,0.45)';
    ctx.fillRect(0, cv.height * 0.38, cv.width, cv.height * 0.06);
    const tex = new THREE.CanvasTexture(cv);
    tex.needsUpdate = true;
    return tex;
  };
  const bakedGroundAo = bakeGroundAo();

  const loader = new GLTFLoader();
  if (token) loader.setRequestHeader({Authorization: 'Bearer ' + token});
  const gltfCache = new Map();
  const streamedStats = {criticalLoaded: 0, deferredLoaded: 0, deferredPending: assembly.streaming.deferred.length};
  const loadGltf = async id => {
    if (!id) return null;
    const rec = byId.get(id); if (!rec) return null;
    if (!gltfCache.has(id)) {
      const gltf = await loader.loadAsync(rec.url);
      gltfCache.set(id, gltf);
      qualityGov.recordAssetBytes(rec.bytes ?? 0);
    }
    return gltfCache.get(id);
  };
  const extractTextureMap = async role => {
    const id = resolveSceneAssetId(role, byId, {context: SCENE_CONTEXT});
    const g = await loadGltf(id);
    if (!g) return null;
    let found = null;
    g.scene.traverse(o => { if (!found && o?.isMesh && o.material?.map) found = o.material.map; });
    if (found) { found.wrapS = found.wrapT = THREE.RepeatWrapping; }
    return found;
  };
  const [stoneMap, cobbleMap, dirtMap] = await Promise.all([
    extractTextureMap('stoneWall'),
    extractTextureMap('cobbleGround'),
    extractTextureMap('dirtGround'),
  ]);
  if (cobbleMap) cobbleMap.repeat.set(6, 22);
  if (dirtMap) dirtMap.repeat.set(16, 16);

  // Ground planes with Poly Haven CC0 PBR maps + baked AO lightmap
  const extGround = new THREE.Mesh(
    new THREE.PlaneGeometry(120, 120),
    new THREE.MeshStandardMaterial({color: dirtMap ? 0x9aa392 : 0x3e4a3d, map: dirtMap ?? null, aoMap: bakedGroundAo, aoMapIntensity: 0.65, roughness: 0.94, metalness: 0.02}),
  );
  extGround.rotation.x = -Math.PI / 2; extGround.receiveShadow = DEVICE_TIER !== 'mobile'; exteriorGroup.add(extGround);
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(6.5, 62),
    new THREE.MeshStandardMaterial({color: cobbleMap ? 0xb5b2a8 : 0x6b6050, map: cobbleMap ?? null, aoMap: bakedGroundAo, aoMapIntensity: 0.45, roughness: 0.92, metalness: 0.04}),
  );
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0.02, 18); road.receiveShadow = DEVICE_TIER !== 'mobile'; exteriorGroup.add(road);

  const tavFloor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshStandardMaterial({color: 0x463222, roughness: 0.9}));
  tavFloor.rotation.x = -Math.PI / 2; tavernGroup.add(tavFloor);
  const th = assembly.lighting.tavernHearth;
  const tavLight = new THREE.PointLight(th.color, th.intensity, th.distance);
  tavLight.position.set(...th.pos); tavernGroup.add(tavLight); flickerLights.push({light: tavLight, base: th.intensity});

  const hallFloor = new THREE.Mesh(new THREE.PlaneGeometry(16, 15), new THREE.MeshStandardMaterial({color: 0x3b3d42, map: stoneMap ?? null, roughness: 0.86}));
  hallFloor.rotation.x = -Math.PI / 2; hallGroup.add(hallFloor);
  for (const tl of assembly.lighting.hallTorches) {
    const pt = new THREE.PointLight(tl.color, tl.intensity, tl.distance);
    pt.position.set(...tl.pos); hallGroup.add(pt); flickerLights.push({light: pt, base: tl.intensity});
  }
  hallGroup.add(new THREE.HemisphereLight(0x7c95b0, 0x2a241e, 0.65));

  // Client-only Time-of-Day / Lighting Mood preview (never mutates authoritative world clock)
  applyMoodFn = idx => {
    const preset = MOOD_PRESETS[idx % MOOD_PRESETS.length];
    const nextAsm = assembleSettlementScene({
      realmKey: appearance.kingdom?.toLowerCase() || 'westmark',
      placeId: PLACE_ID, seed: 128, hour: preset.hour,
      weather: liveTravelScene?.weather?.condition ?? 'clear',
      tier: DEVICE_TIER, availableById: byId, context: SCENE_CONTEXT,
    });
    const L = nextAsm.lighting;
    skyUniforms.uZenith.value.setHex(preset.zenith);
    skyUniforms.uHorizon.value.setHex(preset.horizon);
    scene.background.setHex(L.skyHex);
    scene.fog.color.setHex(L.fogHex);
    scene.fog.density = L.fogDensity;
    hemiLight.color.setHex(L.hemiSky);
    hemiLight.groundColor.setHex(L.hemiGround);
    hemiLight.intensity = L.hemiIntensity;
    sun.color.setHex(L.sunHex);
    sun.intensity = L.sunIntensity;
    sun.position.set(...L.sunPos);
    const nightBoost = preset.id === 'night' ? 1.55 : preset.id === 'dusk' ? 1.25 : 0.8;
    flickerLights.forEach((f, i) => { if (i < 2) f.base = 14 * nightBoost; });
    if ($('moodBtn')) $('moodBtn').textContent = `Light: ${preset.label} (T)`;
  };

  // Procedural House Delmont canon heraldic banner texture (argent, fess sable, crescent — zero crosses)
  const bakeDelmontBannerTexture = () => {
    const cv = document.createElement('canvas');
    cv.width = 128; cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#e8e4d8'; ctx.fillRect(0, 0, 128, 256);
    ctx.fillStyle = '#23201d'; ctx.fillRect(0, 96, 128, 62);
    ctx.beginPath(); ctx.arc(64, 48, 24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8e4d8'; ctx.beginPath(); ctx.arc(72, 42, 20, 0, Math.PI * 2); ctx.fill();
    const tex = new THREE.CanvasTexture(cv);
    tex.needsUpdate = true;
    return tex;
  };
  const delmontBannerMap = bakeDelmontBannerTexture();

  const lodEntries = [];
  const placeProp = async (parent, id, x, z, ry = 0, scale = 1, kind = 'prop', essential = false) => {
    const g = await loadGltf(id); if (!g) return null;
    const obj = g.scene.clone(true);
    obj.position.set(x, 0, z); obj.rotation.y = ry; obj.scale.setScalar(scale);
    applyCinematicMaterials(obj, {kind, stoneMap: kind === 'castle' ? stoneMap : null, tier: DEVICE_TIER});
    if (String(id).includes('flag-banner')) {
      obj.traverse(m => {
        if (m?.isMesh && m.material && !/pole|wood|staff/i.test(`${m.name} ${m.material.name}`)) {
          m.material = m.material.clone();
          m.material.map = delmontBannerMap;
          m.material.color?.set?.(0xffffff);
          m.material.roughness = 0.86;
          m.material.needsUpdate = true;
        }
      });
    }
    parent.add(obj);
    if (parent === exteriorGroup) lodEntries.push({obj, x, z, tris: byId.get(id)?.triangles ?? 500, essential});
    return obj;
  };

  // Instanced vegetation/rock/fence placement (single InstancedMesh draw call when single-mesh geometry exists)
  const placeInstancedGroup = async grp => {
    const g = await loadGltf(grp.modelId); if (!g || !grp.instances.length) return;
    const meshes = [];
    g.scene.traverse(o => { if (o?.isMesh && o.geometry) meshes.push(o); });
    const parent = groupForZone(grp.zone);
    if (meshes.length === 1) {
      const src = meshes[0];
      const mat = Array.isArray(src.material) ? src.material.map(m => m.clone()) : src.material.clone();
      const inst = new THREE.InstancedMesh(src.geometry, mat, grp.instances.length);
      const dummy = new THREE.Object3D();
      grp.instances.forEach((p, idx) => {
        dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, p.ry, 0); dummy.scale.setScalar(p.scale);
        dummy.updateMatrix(); inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      applyCinematicMaterials(inst, {kind: grp.kind, tier: DEVICE_TIER});
      parent.add(inst);
      return;
    }
    for (const p of grp.instances) {
      await placeProp(parent, grp.modelId, p.x, p.z, p.ry, p.scale, grp.kind, false);
    }
  };

  // Phase 1 (CRITICAL): load gatehouse, approach road trees & essential landmarks before first interactive frame
  const criticalArch = assembly.architecture.filter(a => a.priority === 'critical');
  const deferredArch = assembly.architecture.filter(a => a.priority !== 'critical');
  const criticalInst = assembly.instancedGroups.filter(g => g.priority === 'critical');
  const deferredInst = assembly.instancedGroups.filter(g => g.priority !== 'critical');
  await Promise.all([
    ...criticalArch.map(a => placeProp(groupForZone(a.zone), a.modelId, a.x, a.z, a.ry, a.scale, a.kind, a.essential)),
    ...criticalInst.map(g => placeInstancedGroup(g)),
  ]);
  streamedStats.criticalLoaded = assembly.streaming.critical.length;

  // Animated actors: Player Knight, Horse, Authoritative Schedule NPCs, Road Encounter NPC, Companion
  const mixers = [];
  const spawnRig = async (id, fallbackId, scale = 1, matKind = 'character') => {
    const g = (await loadGltf(id)) ?? (fallbackId ? await loadGltf(fallbackId) : null);
    if (!g) return null;
    const mesh = cloneSkeleton(g.scene);
    mesh.scale.setScalar(scale);
    applyCinematicMaterials(mesh, {kind: matKind, tier: DEVICE_TIER});
    const mixer = new THREE.AnimationMixer(mesh);
    const clips = g.animations ?? [];
    const actions = new Map(clips.map(c => [c.name, mixer.clipAction(c)]));
    mixers.push(mixer);
    let current = null;
    const play = desired => {
      const name = selectAnimationClip(clips.map(c => c.name), desired);
      if (!name || current === name) return;
      actions.get(current)?.fadeOut(0.18);
      actions.get(name)?.reset().fadeIn(0.18).play();
      current = name;
    };
    play('idle');
    return {mesh, play, modelId: id};
  };

  const heroKnightId = assembly.heroModelId ?? MODELS.knight;
  const horseModelId = assembly.horseModelId ?? MODELS.horse;
  const extSwordGltf = await loadGltf(resolveSceneAssetId('sword1h', byId, {context: SCENE_CONTEXT}));
  const extShieldGltf = await loadGltf(resolveSceneAssetId('shield', byId, {context: SCENE_CONTEXT}));
  knightExtAttachments = {
    mainHand: extSwordGltf ? extSwordGltf.scene.clone(true) : null,
    offHand: extShieldGltf ? extShieldGltf.scene.clone(true) : null,
  };

  const knightRig = await spawnRig(heroKnightId, MODELS.knightFallback, 1.0, 'character');
  knightRigRef = knightRig;
  if (knightRig) {
    refreshAppearance();
    scene.add(knightRig.mesh);
  }

  const horseRig = await spawnRig(horseModelId, null, 0.65, 'mount');
  if (horseRig) exteriorGroup.add(horseRig.mesh);

  // Authoritative schedule-driven NPCs ONLY (tavern, great hall, courtyard household — zero invented NPCs)
  const npcRigs = new Map();
  for (const n of assembly.npcs) {
    const rig = await spawnRig(n.modelId, MODELS.npcMale, 1.0, 'character');
    if (rig) {
      rig.mesh.position.set(n.x, 0, n.z);
      rig.mesh.rotation.y = n.yaw;
      groupForZone(n.zone).add(rig.mesh);
      npcRigs.set(n.id, rig);
      if (n.zone === 'exterior') lodEntries.push({obj: rig.mesh, x: n.x, z: n.z, tris: byId.get(n.modelId)?.triangles ?? 3200, essential: false});
    }
  }
  // Authoritative pending road encounter NPC on forest approach road (only when server exploration.encounter exists)
  let encounterRig = null;
  if (assembly.roadEncounter) {
    encounterRig = await spawnRig(assembly.roadEncounter.modelId, MODELS.npcMale, 1.0, 'character');
    if (encounterRig) {
      encounterRig.mesh.position.set(assembly.roadEncounter.x, 0, assembly.roadEncounter.z);
      encounterRig.mesh.rotation.y = assembly.roadEncounter.yaw;
      exteriorGroup.add(encounterRig.mesh);
    }
  }
  let companionRig = null;
  let lastLodMetrics = null;
  let activeTier = DEVICE_TIER;

  // Phase 2 (LAZY STREAMING): stream deferred courtyard props, outer forest & interiors without blocking first frame
  const streamDeferred = async () => {
    for (const a of deferredArch) {
      await placeProp(groupForZone(a.zone), a.modelId, a.x, a.z, a.ry, a.scale, a.kind, a.essential);
    }
    for (const g of deferredInst) {
      await placeInstancedGroup(g);
    }
    streamedStats.deferredLoaded = assembly.streaming.deferred.length;
    streamedStats.deferredPending = 0;
  };
  setTimeout(() => { streamDeferred().catch(() => {}); }, 120);

  globalThis.__delmontDebug = {
    getStats: () => ({
      tier: activeTier,
      context: SCENE_CONTEXT,
      heroModelId: heroKnightId,
      horseModelId,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      lod: lastLodMetrics,
      streaming: {...streamedStats, plannedBytes: assembly.streaming.totalAssetBytes},
      telemetry: qualityGov.snapshot(),
    }),
  };

  // Pointer-drag camera orbit & wheel zoom (desktop + mobile touch)
  const canvasEl = $('view');
  let dragging = false, lastX = 0, lastY = 0;
  canvasEl.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; lastY = e.clientY; });
  addEventListener('pointerup', () => { dragging = false; });
  addEventListener('pointermove', e => {
    if (!dragging) return;
    camYawOffset -= (e.clientX - lastX) * 0.006;
    camPitch = Math.max(0.08, Math.min(0.85, camPitch + (e.clientY - lastY) * 0.004));
    lastX = e.clientX; lastY = e.clientY;
  });
  canvasEl.addEventListener('wheel', e => {
    camZoomOffset = Math.max(-3.5, Math.min(8.0, camZoomOffset + e.deltaY * 0.01));
  }, {passive: true});

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  const clock = new THREE.Clock();
  let lastHudPerfMs = 0;
  function frame() {
    requestAnimationFrame(frame);
    const dt = clock.getDelta();
    stepMovement(st, keys, dt);

    if (knightRig) {
      knightRig.mesh.position.set(st.player.x, st.horse.mounted ? 1.15 : 0, st.player.z);
      knightRig.mesh.rotation.y = st.player.yaw;
      knightRig.play(st.horse.mounted ? 'mounted' : (st.player.moving ? (keys.sprint ? 'run' : 'walk') : 'idle'));
    }
    if (horseRig) {
      horseRig.mesh.position.set(st.horse.x, 0, st.horse.z);
      horseRig.mesh.rotation.y = st.horse.yaw;
      horseRig.play(st.horse.mounted && st.player.moving ? 'run' : 'idle');
    }
    if (st.companion && !companionRig) {
      const existing = npcRigs.get(st.companion.id);
      if (existing) { scene.add(existing.mesh); companionRig = existing; }
    }
    if (companionRig && st.companion) {
      companionRig.mesh.position.set(st.companion.x, 0, st.companion.z);
      companionRig.mesh.rotation.y = st.companion.yaw;
      companionRig.play(st.companion.moving ? 'walk' : 'idle');
    }

    // Orbitable 3rd-person, 1st-person, and cinematic zone compositions
    if (camMode === 'first') {
      const eyeY = st.horse.mounted ? 2.45 : 1.68;
      const fx = Math.sin(st.player.yaw), fz = Math.cos(st.player.yaw);
      camera.position.set(st.player.x + fx * 0.25, eyeY, st.player.z + fz * 0.25);
      camera.lookAt(st.player.x + fx * 14, eyeY - 0.15, st.player.z + fz * 14);
    } else {
      const comp = encounterDrawerOpen && st.roadEncounter
        ? CAMERA_COMPOSITIONS.encounter_twoshot
        : st.zone === 'tavern'
          ? CAMERA_COMPOSITIONS.tavern_hearth
          : (st.zone === 'exterior' && st.player.z < 17 && st.player.z > 9 && !st.milestones.enteredGate
            ? CAMERA_COMPOSITIONS.gate_arrival
            : (st.zone === 'exterior' && st.player.z > 22 && !st.milestones.enteredGate
              ? CAMERA_COMPOSITIONS.approach_establishing
              : CAMERA_COMPOSITIONS.third_person));
      const baseDist = st.zone === 'great_hall' ? 8.2 : (st.horse.mounted ? Math.max(comp.dist, 11.2) : comp.dist);
      const camDist = Math.max(4.2, baseDist + camZoomOffset);
      const effYaw = camYawOffset || (st.zone === 'exterior' && !dragging ? comp.yawOffset * 0.35 : 0);
      const targetX = st.player.x + Math.sin(effYaw) * Math.cos(camPitch) * camDist;
      const targetY = 1.4 + Math.sin(camPitch) * camDist + (st.horse.mounted ? 1.0 : 0);
      const targetZ = st.player.z + Math.cos(effYaw) * Math.cos(camPitch) * camDist;
      camera.position.lerp(new THREE.Vector3(targetX, targetY, targetZ), 0.14);
      camera.lookAt(st.player.x, 1.35, st.player.z);
    }

    // Subtle organic firelight flicker (disabled under prefers-reduced-motion)
    const nowT = performance.now();
    if (!prefersReducedMotion()) {
      const pulse = 1 + Math.sin(nowT * 0.008) * 0.10 + Math.cos(nowT * 0.019) * 0.05;
      for (const fl of flickerLights) fl.light.intensity = fl.base * pulse;
      for (let i = 0; i < flameCones.length; i++) flameCones[i].scale.y = 0.92 + Math.sin(nowT * 0.014 + i * 2) * 0.16;
    }
    gateBeacon.visible = !st.milestones.enteredGate;
    encBeacon.visible = Boolean(st.roadEncounter) && st.zone === 'exterior';

    for (const m of mixers) m.update(dt);
    if (encounterRig) encounterRig.mesh.visible = Boolean(st.roadEncounter) && st.zone === 'exterior';
    if (knightRig && st.horse.mounted) {
      const pose = applyRiderPoseToRig(knightRig.mesh, {mounted: true});
      knightRig.mesh.position.y = pose.seatOffsetY;
    }
    if (st.zone === 'exterior') {
      lastLodMetrics = applySceneLods(lodEntries, camera.position, {tier: activeTier === 'mobile-low' ? 'mobile' : activeTier});
    }
    renderer.render(scene, camera);
    const govRes = qualityGov.recordFrame(dt * 1000, {
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      heapBytes: performance?.memory?.usedJSHeapSize ?? null,
    });
    if (govRes.changed) {
      activeTier = govRes.tier;
      renderer.setPixelRatio(Math.min(govRes.settings.dprCap, devicePixelRatio || 1));
      if (renderer.shadowMap) renderer.shadowMap.enabled = govRes.settings.shadows;
      sun.castShadow = govRes.settings.shadows;
    }
    const nowMs = performance.now();
    if ($('perfChip') && nowMs - lastHudPerfMs > 900) {
      lastHudPerfMs = nowMs;
      const snap = qualityGov.snapshot();
      $('perfChip').textContent = `${snap.fps}fps · ${snap.drawCalls}dc · ${snap.tier} (${snap.runtime.runtimeKind})`;
    }
    renderObjectives();
  }
  frame();
}

// Desktop keyboard + mobile touch bindings
const KEY_MAP = {KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right'};
addEventListener('keydown', e => {
  if (e.code === 'Tab') { e.preventDefault(); $('drawer').hidden ? openMapDrawer() : closeDrawer(); return; }
  if (KEY_MAP[e.code]) keys[KEY_MAP[e.code]] = true;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.sprint = true;
  if (e.code === 'KeyE') triggerInteract();
  if (e.code === 'KeyV') { camMode = camMode === 'first' ? 'third' : 'first'; renderObjectives(); }
  if (e.code === 'KeyT') { moodIdx = (moodIdx + 1) % MOOD_PRESETS.length; applyMoodFn?.(moodIdx); }
  if (e.code === 'KeyH') { $('drawer').hidden ? openHouseholdDrawer() : closeDrawer(); }
  if (e.code === 'KeyM') { const r = toggleMount(st); refreshAppearance(); toast(r.ok ? (r.mounted ? 'Mounted horse!' : 'Dismounted.') : r.reason); renderObjectives(); }
  if (e.code === 'KeyG') { $('drawer').hidden ? openWardrobeDrawer() : closeDrawer(); }
});
addEventListener('keyup', e => {
  if (KEY_MAP[e.code]) keys[KEY_MAP[e.code]] = false;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.sprint = false;
});

for (const btn of document.querySelectorAll('.dlPad button[data-dir]')) {
  const dir = btn.dataset.dir;
  const set = v => e => { e.preventDefault(); keys[dir] = v; };
  btn.addEventListener('pointerdown', set(true));
  btn.addEventListener('pointerup', set(false));
  btn.addEventListener('pointerleave', set(false));
  btn.addEventListener('pointercancel', set(false));
}
$('actBtn').onclick = triggerInteract;
$('mountBtn').onclick = () => { const r = toggleMount(st); refreshAppearance(); toast(r.ok ? (r.mounted ? 'Mounted horse!' : 'Dismounted.') : r.reason); renderObjectives(); };
if ($('runBtn')) $('runBtn').onclick = () => { keys.sprint = !keys.sprint; $('runBtn').setAttribute('aria-pressed', String(keys.sprint)); $('runBtn').textContent = keys.sprint ? 'Walk' : 'Run'; };
if ($('moodBtn')) $('moodBtn').onclick = () => { moodIdx = (moodIdx + 1) % MOOD_PRESETS.length; applyMoodFn?.(moodIdx); };
if ($('camBtn')) $('camBtn').onclick = () => { camMode = camMode === 'first' ? 'third' : 'first'; renderObjectives(); };
if ($('houseBtn')) $('houseBtn').onclick = () => { $('drawer').hidden ? openHouseholdDrawer() : closeDrawer(); };
$('gearBtn').onclick = () => { $('drawer').hidden ? openWardrobeDrawer() : closeDrawer(); };
$('mapBtn').onclick = () => { $('drawer').hidden ? openMapDrawer() : closeDrawer(); };
$('leaveBtn').onclick = leaveTownToAtlas;

await syncServer();
renderObjectives();
bootThree().catch(e => toast('3D prototype unavailable: ' + e.message));
