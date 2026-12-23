// DELMONT-PLAYABLE-70 (DEV ONLY, PROVISIONAL): playable Three.js vertical slice connecting
// verified CC0/G6 GLBs (/dev/slice/models) to real authoritative server routes (/state, /wardrobe,
// /settlement, /tavern-conversation, /recruit, /service, /society). Zero standees, zero fake state.
import {
  PLACE_ID, MODELS, ANCHORS,
  createSliceState, setTavernSchedule, stepMovement, toggleMount, enterTavern, exitTavern,
  enterGreatHall, exitGreatHall, bindCompanion, nearbyInteraction, selectAnimationClip, objectivesOf,
} from './delmont-core.js';
import {resolveCharacterAppearance, applyAppearanceToRig} from './character-appearance.js';
import {adaptLivingScene, presentHouseholdInZone, describeNpcActionAvailability} from './living-scene-adapter.js';

const $ = id => document.getElementById(id);
const token = localStorage.getItem('io.token') || localStorage.getItem('token') || localStorage.getItem('ironToken') || '';
const SLICE_BASE = location.pathname.startsWith('/preview/delmont-3d/') ? '/preview/delmont-3d' : '/dev/slice';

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
let liveState = null, liveWardrobe = null, liveSettlement = null, liveTravelScene = null;
let livingAdapted = adaptLivingScene({hour: st.hour});
let appearance = resolveCharacterAppearance({});
let camMode = 'third', camYawOffset = 0, camPitch = 0.28, camZoomOffset = 0;
let knightRigRef = null;
const keys = {forward: false, back: false, left: false, right: false, sprint: false};

function renderObjectives() {
  const ul = $('objList');
  ul.replaceChildren();
  for (const o of objectivesOf(st)) {
    const li = document.createElement('li');
    li.className = o.done ? 'done' : '';
    li.textContent = (o.done ? '\u2713 ' : '\u25cb ') + o.label;
    ul.append(li);
  }
  const zoneTitle = st.zone === 'tavern'
    ? 'Delmont Tavern Interior'
    : st.zone === 'great_hall'
      ? 'Castle Delmont Great Hall'
      : (st.milestones.enteredGate ? 'Castle Delmont Courtyard' : 'Approach Road');
  $('zoneBadge').textContent = zoneTitle;
  if ($('gearChip')) $('gearChip').textContent = `${appearance.houseLabel} · ${appearance.rankLabel} · ${appearance.equipped.count} worn`;
  if ($('camBtn')) $('camBtn').textContent = camMode === 'first' ? 'Camera: 1st (V)' : 'Camera: 3rd (V)';
  const near = nearbyInteraction(st);
  const act = $('actBtn');
  if (near) { act.disabled = false; act.textContent = near.label + ' (E)'; }
  else { act.disabled = true; act.textContent = st.zone === 'tavern' ? 'Approach NPC or door' : st.zone === 'great_hall' ? 'Approach steward or exit door' : 'Ride through gate to Courtyard'; }
  $('mountBtn').textContent = st.horse.mounted ? 'Dismount (M)' : 'Mount (M)';
  $('mountBtn').disabled = st.zone !== 'exterior';
}

function refreshAppearance() {
  appearance = resolveCharacterAppearance({actor: liveState?.actor ?? null, wardrobe: liveWardrobe, mounted: st.horse.mounted});
  if (knightRigRef?.mesh) applyAppearanceToRig(knightRigRef.mesh, appearance);
}

async function syncServer() {
  if (!token) {
    $('actorBadge').textContent = 'Sign in on / first to persist consequences';
    return;
  }
  try {
    [liveState, liveWardrobe, liveSettlement, liveTravelScene] = await Promise.all([
      api('/state'),
      api('/wardrobe'),
      api('/settlement?place=' + encodeURIComponent(PLACE_ID)).catch(() => null),
      api('/travel/scene').catch(() => null),
    ]);
    const a = liveState.actor;
    $('actorBadge').textContent = `${a.name} · ${a.gold}g · ${a.soldiers} troops · Day ${liveState.day}`;
    if ((liveWardrobe?.owned ?? []).some(o => o.worn)) st.milestones.equipped = true;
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

function closeDrawer() { $('drawer').hidden = true; st.activeNpcId = null; }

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
    box.append(mealBtn, roomBtn);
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

async function triggerInteract() {
  const near = nearbyInteraction(st);
  if (!near) return;
  if (near.kind === 'mount-horse' || near.kind === 'dismount-horse') {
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

  const renderer = new THREE.WebGLRenderer({canvas: $('view'), antialias: true});
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x3a4d60);
  scene.fog = new THREE.FogExp2(0x46586c, 0.011);

  const camera = new THREE.PerspectiveCamera(54, innerWidth / innerHeight, 0.1, 200);
  scene.add(new THREE.HemisphereLight(0x88a4c2, 0x222933, 0.92));
  const sun = new THREE.DirectionalLight(0xdce6f2, 1.25);
  sun.position.set(22, 34, 24); sun.castShadow = true;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x698db5, 0.55);
  rim.position.set(-24, 18, -18); scene.add(rim);

  exteriorGroup = new THREE.Group(); scene.add(exteriorGroup);
  tavernGroup = new THREE.Group(); tavernGroup.visible = false; scene.add(tavernGroup);
  hallGroup = new THREE.Group(); hallGroup.visible = false; scene.add(hallGroup);

  // Ground planes
  const extGround = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), new THREE.MeshStandardMaterial({color: 0x3e4a3d, roughness: 0.95}));
  extGround.rotation.x = -Math.PI / 2; extGround.receiveShadow = true; exteriorGroup.add(extGround);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 48), new THREE.MeshStandardMaterial({color: 0x6b6050, roughness: 0.96}));
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0.02, 16); exteriorGroup.add(road);

  const tavFloor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshStandardMaterial({color: 0x463222, roughness: 0.9}));
  tavFloor.rotation.x = -Math.PI / 2; tavernGroup.add(tavFloor);
  tavernGroup.add(new THREE.PointLight(0xe88a3a, 14, 22).translateY(3.4));

  const hallFloor = new THREE.Mesh(new THREE.PlaneGeometry(16, 15), new THREE.MeshStandardMaterial({color: 0x3b3d42, roughness: 0.85}));
  hallFloor.rotation.x = -Math.PI / 2; hallGroup.add(hallFloor);
  hallGroup.add(new THREE.PointLight(0xe88636, 16, 24).translateX(-3.6).translateY(3.5).translateZ(-2.5));
  hallGroup.add(new THREE.PointLight(0xe88636, 16, 24).translateX(3.6).translateY(3.5).translateZ(-2.5));
  hallGroup.add(new THREE.HemisphereLight(0x7c95b0, 0x2a241e, 0.65));

  const loader = new GLTFLoader();
  if (token) loader.setRequestHeader({Authorization: 'Bearer ' + token});
  const gltfCache = new Map();
  const loadGltf = async id => {
    const rec = byId.get(id); if (!rec) return null;
    if (!gltfCache.has(id)) gltfCache.set(id, await loader.loadAsync(rec.url));
    return gltfCache.get(id);
  };
  const placeProp = async (parent, id, x, z, ry = 0, scale = 1) => {
    const g = await loadGltf(id); if (!g) return null;
    const obj = g.scene.clone(true);
    obj.position.set(x, 0, z); obj.rotation.y = ry; obj.scale.setScalar(scale);
    parent.add(obj); return obj;
  };

  // Build Castle Delmont gatehouse, flanking walls, towers, courtyard inn & props
  await Promise.all([
    placeProp(exteriorGroup, MODELS.castleGate, 0, 10, 0, 3.2),
    placeProp(exteriorGroup, MODELS.castleTowerBase, -6.5, 10, 0, 3.2),
    placeProp(exteriorGroup, MODELS.castleTowerTop, -6.5, 10, 0, 3.2),
    placeProp(exteriorGroup, MODELS.castleTowerBase, 6.5, 10, 0, 3.2),
    placeProp(exteriorGroup, MODELS.castleTowerTop, 6.5, 10, 0, 3.2),
    placeProp(exteriorGroup, MODELS.castleWall, -12, 10, 0, 3.2),
    placeProp(exteriorGroup, MODELS.castleWall, 12, 10, 0, 3.2),
    placeProp(exteriorGroup, MODELS.castleBanner, -3.5, 11.4, 0, 2.5),
    placeProp(exteriorGroup, MODELS.castleBanner, 3.5, 11.4, 0, 2.5),
    placeProp(exteriorGroup, MODELS.tavern, 14.5, -3.5, -Math.PI / 2, 1.4),
    placeProp(exteriorGroup, MODELS.stable, -11, 22, Math.PI / 2, 1.3),
    placeProp(exteriorGroup, MODELS.well, 0, -2, 0, 1.2),
    placeProp(exteriorGroup, MODELS.house, -12, -4, Math.PI / 3, 1.3),
    placeProp(exteriorGroup, MODELS.cart, 7.5, 22, 0.4, 1.1),
    placeProp(exteriorGroup, MODELS.treeLarge, -15, 29, 0, 2.5),
    placeProp(exteriorGroup, MODELS.treeLarge, 14, 27, 1.2, 2.5),
    // Tavern interior props (barrels, benches, crates)
    placeProp(tavernGroup, MODELS.barrel, -4.5, -3.5, 0, 1.1),
    placeProp(tavernGroup, MODELS.barrel, -3.5, -3.8, 0.6, 1.1),
    placeProp(tavernGroup, MODELS.bench, 2.4, -0.5, 0, 1.1),
    placeProp(tavernGroup, MODELS.crate, 4.2, -3.2, 0.3, 1.1),
    // Courtyard Smithy / Keep approach props
    placeProp(exteriorGroup, MODELS.castleGate, 0, -14.5, 0, 2.8),
    placeProp(exteriorGroup, MODELS.barrel, -11.5, -2.5, 0, 1.0),
    placeProp(exteriorGroup, MODELS.crate, -12.6, -4.5, 0.2, 1.0),
    // Great Hall interior banners & furniture
    placeProp(hallGroup, MODELS.castleBanner, -4.2, -5.8, 0, 2.4),
    placeProp(hallGroup, MODELS.castleBanner, 4.2, -5.8, 0, 2.4),
    placeProp(hallGroup, MODELS.bench, -3.2, 0.8, Math.PI / 2, 1.15),
    placeProp(hallGroup, MODELS.bench, 3.2, 0.8, -Math.PI / 2, 1.15),
    placeProp(hallGroup, MODELS.barrel, -5.8, -4.2, 0, 1.05),
    placeProp(hallGroup, MODELS.crate, 5.8, -4.2, 0.5, 1.05),
  ]);

  // Animated actors: Player Knight, Horse, Tavern NPCs, Companion
  const mixers = [];
  const spawnRig = async (id, fallbackId, scale = 1) => {
    const g = (await loadGltf(id)) ?? (fallbackId ? await loadGltf(fallbackId) : null);
    if (!g) return null;
    const mesh = cloneSkeleton(g.scene);
    mesh.scale.setScalar(scale);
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
    return {mesh, play};
  };

  const knightRig = await spawnRig(MODELS.knight, MODELS.knightFallback, 1.0);
  knightRigRef = knightRig;
  if (knightRig) {
    applyAppearanceToRig(knightRig.mesh, appearance);
    scene.add(knightRig.mesh);
  }

  const horseRig = await spawnRig(MODELS.horse, null, 0.65);
  if (horseRig) exteriorGroup.add(horseRig.mesh);

  const npcRigs = new Map();
  for (let i = 0; i < st.npcs.length; i++) {
    const n = st.npcs[i];
    const rig = await spawnRig(i % 2 === 0 ? MODELS.npcMale : MODELS.npcFemale, null, 1.0);
    if (rig) { rig.mesh.position.set(n.x, 0, n.z); tavernGroup.add(rig.mesh); npcRigs.set(n.id, rig); }
  }
  // Great Hall household NPCs (only those scheduled on duty)
  const hallMembers = presentHouseholdInZone(livingAdapted, 'great_hall', st.hour);
  for (let i = 0; i < Math.min(hallMembers.length, ANCHORS.hallNpcSpots.length); i++) {
    const rig = await spawnRig(i % 2 === 0 ? MODELS.npcMale : MODELS.npcFemale, null, 1.0);
    if (rig) {
      const spot = ANCHORS.hallNpcSpots[i];
      rig.mesh.position.set(spot.x, 0, spot.z);
      hallGroup.add(rig.mesh);
    }
  }
  let companionRig = null;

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

    // Orbitable 3rd-person or 1st-person camera
    if (camMode === 'first') {
      const eyeY = st.horse.mounted ? 2.45 : 1.68;
      const fx = Math.sin(st.player.yaw), fz = Math.cos(st.player.yaw);
      camera.position.set(st.player.x + fx * 0.25, eyeY, st.player.z + fz * 0.25);
      camera.lookAt(st.player.x + fx * 14, eyeY - 0.15, st.player.z + fz * 14);
    } else {
      const baseDist = st.zone === 'tavern' ? 7.2 : st.zone === 'great_hall' ? 8.2 : (st.horse.mounted ? 11.5 : 8.5);
      const camDist = Math.max(4.2, baseDist + camZoomOffset);
      const targetX = st.player.x + Math.sin(camYawOffset) * Math.cos(camPitch) * camDist;
      const targetY = 1.4 + Math.sin(camPitch) * camDist + (st.horse.mounted ? 1.0 : 0);
      const targetZ = st.player.z + Math.cos(camYawOffset) * Math.cos(camPitch) * camDist;
      camera.position.lerp(new THREE.Vector3(targetX, targetY, targetZ), 0.14);
      camera.lookAt(st.player.x, 1.35, st.player.z);
    }

    for (const m of mixers) m.update(dt);
    renderer.render(scene, camera);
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
if ($('camBtn')) $('camBtn').onclick = () => { camMode = camMode === 'first' ? 'third' : 'first'; renderObjectives(); };
if ($('houseBtn')) $('houseBtn').onclick = () => { $('drawer').hidden ? openHouseholdDrawer() : closeDrawer(); };
$('gearBtn').onclick = () => { $('drawer').hidden ? openWardrobeDrawer() : closeDrawer(); };
$('mapBtn').onclick = () => { $('drawer').hidden ? openMapDrawer() : closeDrawer(); };
$('leaveBtn').onclick = leaveTownToAtlas;

await syncServer();
renderObjectives();
bootThree().catch(e => toast('3D prototype unavailable: ' + e.message));
