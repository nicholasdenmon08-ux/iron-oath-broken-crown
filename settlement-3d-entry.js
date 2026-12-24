// SETTLEMENT-3D-ENTRY-78: Automatic 3D settlement entry, building interior transitions,
// Atlas/road-journey exit restoration, and loading/error recovery for the Nicholas-only
// gated Delmont preview RC (DELMONT-PREVIEW-RC-77).
//
// Zero top-level Three.js or DOM dependency so Node tests verify exact routing, fallback,
// transition context preservation, and error recovery deterministically.
export const SETTLEMENT_3D_ENTRY_VERSION = 1;

// Initial Nicholas-only gated RC enables automatic 3D entry ONLY for supported Delmont locations.
// Every other settlement explicitly retains the existing 2D settlement view (no dead buttons).
export const SUPPORTED_3D_SETTLEMENTS = Object.freeze([
  'region-5-p0-c0-f0-fort', // Castle Delmont
  'region-5-p0-c0-f0',      // Castle Delmont approach / fiefdom
]);
const SUPPORTED_SET = new Set(SUPPORTED_3D_SETTLEMENTS);

export function isSupported3dSettlement(placeId) {
  return typeof placeId === 'string' && SUPPORTED_SET.has(placeId);
}

// Authoritative decision for "Walk around town" (integration-ui.js render()):
// Enters 3D automatically ONLY when server authenticated preview3d === true AND placeId is
// a supported Delmont location AND user hasn't forced 2D AND WebGL is available.
export function resolveSettlementEntry({state, placeId, force2d = false, webglSupported = true} = {}) {
  if (!state?.preview3d) {
    return {mode: '2d', placeId, reason: 'not-enabled', label: null};
  }
  if (!isSupported3dSettlement(placeId)) {
    return {
      mode: '2d', placeId, reason: 'unsupported-location',
      label: 'Standard settlement view (3D preview is enabled for Castle Delmont only).',
    };
  }
  if (force2d) {
    return {mode: '2d', placeId, reason: 'user-fallback-2d', label: '2D settlement view selected.'};
  }
  if (!webglSupported) {
    return {mode: '2d', placeId, reason: 'webgl-unavailable', label: 'WebGL is unavailable on this device; showing 2D settlement view.'};
  }
  return {
    mode: '3d',
    placeId,
    configUrl: '/preview/delmont-3d/config',
    modelsUrl: '/preview/delmont-3d/models',
    reason: 'supported-delmont-preview',
    label: 'Entering 3D Castle Delmont (Nicholas-only preview)',
  };
}

// Preserve authoritative character location, equipment, horse, companions, time, and return target
// across Atlas <-> 3D Settlement <-> Interior transitions (zero teleportation or state drift).
export function buildTransitionContext({state, exploration, wardrobe, placeId} = {}) {
  const actor = state?.actor ?? {};
  const journey = exploration?.journey ?? null;
  const wornItems = (wardrobe?.owned ?? []).filter(o => o?.worn).map(o => ({id: o.id, type: o.type, slot: o.slot, name: o.name}));
  const companions = (state?.service?.followers ?? []).map(([id, info]) => ({id, role: info?.role ?? 'Retainer'}));
  return {
    actorId: actor.id ?? null,
    actorName: actor.name ?? 'Traveler',
    authoritativeLocation: exploration?.location ?? actor.regionId ?? null,
    placeId,
    day: state?.day ?? 0,
    gold: actor.gold ?? 0,
    soldiers: actor.soldiers ?? 0,
    wornItems,
    hasHorse: wornItems.some(i => i.slot === 'mount' || /horse|mount/i.test(String(i.type ?? ''))) || (actor.soldiers ?? 0) >= 0,
    companions,
    journeyActive: !!journey,
    journeyDestination: journey?.destination ?? exploration?.journeyView?.to?.name ?? null,
    returnTarget: journey ? 'road-journey' : 'atlas',
    returnLabel: journey ? 'Return to Road Journey' : 'Exit to Strategic Atlas',
  };
}

// Classify any loading/WebGL/network/auth failure into a clean recovery message for automatic 2D fallback.
export function classifyTransitionError(err) {
  const msg = String(err?.message ?? err ?? 'Unknown error');
  if (/\b409\b/.test(msg)) return {code: 'not-present', fallback: '2d', message: 'You are not at the castle now, so it cannot be explored.'};
  if (/404|401|403|not found/i.test(msg)) {
    return {code: 'unauthorized-or-disabled', fallback: '2d', message: '3D preview is not enabled for this session; showing standard settlement view.'};
  }
  if (/webgl|context|canvas/i.test(msg)) {
    return {code: 'webgl-error', fallback: '2d', message: '3D graphics could not initialize on this device; showing 2D settlement view.'};
  }
  if (/no verified|0 models|assetRoot/i.test(msg)) {
    return {code: 'assets-unavailable', fallback: '2d', message: '3D preview assets are not mounted on this server; showing 2D settlement view.'};
  }
  return {code: 'load-error', fallback: '2d', message: '3D settlement could not load (' + msg + '); showing 2D settlement view.'};
}

// SETTLEMENT-MAP-EXIT-79: Preserve exact 3D character position & scene state across Open Map <-> Close Map
// and compute authoritative Leave Town exit plan respecting existing travel rules.
export function captureSceneSnapshot(s = {}) {
  return {
    zone: s.zone ?? 'exterior',
    px: Number(s.px ?? 0),
    pz: Number(s.pz ?? 30),
    yaw: Number(s.yaw ?? Math.PI),
    mounted: Boolean(s.mounted),
    hx: Number(s.hx ?? -3.2),
    hz: Number(s.hz ?? 24.5),
    companion: s.companion ? {...s.companion} : null,
    placeId: s.placeId ?? null,
    day: Number(s.day ?? 0),
  };
}

export function createMapOverlayController(getSceneState, applySceneState) {
  let mapOpen = false;
  let saved = null;
  return {
    isOpen: () => mapOpen,
    snapshot: () => (saved ? {...saved, companion: saved.companion ? {...saved.companion} : null} : null),
    openMap() {
      if (!mapOpen) saved = captureSceneSnapshot(getSceneState());
      mapOpen = true;
      return this.snapshot();
    },
    closeMap() {
      if (!mapOpen) return null;
      const snap = this.snapshot();
      mapOpen = false;
      if (snap && typeof applySceneState === 'function') applySceneState(snap);
      return snap;
    },
  };
}

export function buildLeaveTownPlan({state, exploration, placeId} = {}) {
  const loc = exploration?.location ?? state?.actor?.regionId ?? placeId;
  const inSubVenue = Boolean(exploration?.venue && loc && placeId && loc !== placeId);
  const journeyActive = Boolean(exploration?.journey);
  return {
    authoritativePlaceId: placeId ?? loc ?? null,
    needsVenueExit: inSubVenue,
    venueExitPayload: inSubVenue ? {destination: placeId} : null,
    atlasTarget: 'Strategic atlas',
    selectedPlaceId: placeId ?? loc ?? null,
    allowOnwardJourney: !journeyActive,
    journeyBlockedReason: journeyActive ? 'A road journey is already underway; manage or halt it on the Strategic Atlas.' : null,
  };
}

export function detectWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

// Browser-only embedded 3D settlement mount called directly from integration-ui.js when
// "Walk around town" resolves to mode === '3d'. Uses Bearer auth for all /preview/delmont-3d/*
// endpoints and falls back cleanly to 2D on any error or user request.
export async function mountSettlement3d(stage, {placeId, state, exploration, api, token, onOpenMap, onLeaveTown, onExit, onFallback2d, onChanged} = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'io3dShell';
  wrap.style.cssText = 'position:relative;width:100%;min-height:540px;height:72vh;background:#120f0c;border:1px solid #8a6c3c;border-radius:10px;overflow:hidden;color:#efe5ce;font:14px/1.4 system-ui,-apple-system,sans-serif';

  const bar = document.createElement('div');
  bar.style.cssText = 'position:relative;z-index:20;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;background:rgba(20,16,12,.94);border-bottom:1px solid #8a6c3c;font-size:12.5px';
  const title = document.createElement('strong');
  title.style.color = '#e6c47a';
  title.textContent = 'PROVISIONAL \u00b7 3D Castle Delmont (Opt-In Preview)';
  const btns = document.createElement('div');
  btns.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px';

  const mkBtn = (text, primary, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.style.cssText = `min-height:44px;padding:8px 12px;border-radius:8px;border:1px solid ${primary ? '#e6c47a' : '#8a6c3c'};background:${primary ? '#7d5b28' : 'rgba(33,27,20,.94)'};color:#f5ead2;font:600 13px system-ui,sans-serif;cursor:pointer`;
    b.onclick = fn;
    return b;
  };

  let alive = true;
  let cleanup = () => {};
  const destroy = () => { alive = false; cleanup(); wrap.remove(); };

  const wardrobe = await api('/wardrobe').catch(() => null);
  const tctx = buildTransitionContext({state, exploration, wardrobe, placeId});

  let zone = 'exterior', mounted = false, px = 0, pz = 30, yaw = Math.PI, hx = -3.2, hz = 24.5;
  let extRef = null, tavRef = null;
  const mapCtrl = createMapOverlayController(
    () => ({zone, px, pz, yaw, mounted, hx, hz, placeId, day: tctx.day}),
    snap => {
      zone = snap.zone; px = snap.px; pz = snap.pz; yaw = snap.yaw;
      mounted = snap.mounted; hx = snap.hx; hz = snap.hz;
      if (extRef) extRef.visible = zone === 'exterior';
      if (tavRef) tavRef.visible = zone === 'tavern';
      wrap.hidden = false;
    },
  );

  const openMapBtn = mkBtn('Open Map (Tab)', false, () => {
    const snap = mapCtrl.openMap();
    wrap.hidden = true;
    onOpenMap?.(snap, () => mapCtrl.closeMap());
  });
  const leaveTownBtn = mkBtn('Leave Town', true, async () => {
    leaveTownBtn.disabled = true;
    const plan = buildLeaveTownPlan({state, exploration, placeId});
    if (plan.needsVenueExit && plan.venueExitPayload) {
      await api('/personal-travel', plan.venueExitPayload).catch(() => {});
    }
    destroy();
    (onLeaveTown ?? onExit)?.(plan, tctx);
  });

  btns.append(
    openMapBtn,
    leaveTownBtn,
    mkBtn('2D Settlement View', false, () => { destroy(); onFallback2d?.('Switched to 2D settlement view.'); }),
  );
  bar.append(title, btns);

  const loading = document.createElement('div');
  loading.style.cssText = 'position:absolute;inset:52px 0 0 0;z-index:15;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:rgba(18,15,12,.92);padding:20px;text-align:center';
  loading.textContent = `Loading 3D Castle Delmont for ${tctx.actorName} (Day ${tctx.day}, ${tctx.wornItems.length} equipped, ${tctx.soldiers} troops)\u2026`;

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:calc(100% - 52px);display:block;touch-action:none';
  wrap.append(bar, loading, canvas);
  stage.replaceChildren(wrap);

  try {
    const authHeaders = token ? {Authorization: 'Bearer ' + token} : {};
    const cfgRes = await fetch('/preview/delmont-3d/config', {headers: authHeaders});
    if (!cfgRes.ok) throw Error('HTTP ' + cfgRes.status);
    const cfg = await cfgRes.json();
    if (!cfg.assetRootConfigured || !cfg.availableModels) throw Error('0 models configured on server (assetRoot)');

    const modRes = await fetch('/preview/delmont-3d/models', {headers: authHeaders});
    if (!modRes.ok) throw Error('HTTP ' + modRes.status);
    const manifest = await modRes.json(); if (!alive) return {destroy};
    const byId = new Map((manifest.models ?? []).map(m => [m.id, m]));

    const [THREE, {GLTFLoader}, {clone: cloneSkeleton}, settlement] = await Promise.all([
      import('/vendor/three/three.module.js'),
      import('/vendor/three/addons/loaders/GLTFLoader.js'),
      import('/vendor/three/addons/utils/SkeletonUtils.js'),
      api('/settlement?place=' + encodeURIComponent(placeId)).catch(() => null),
    ]);
    if (!alive) return {destroy};

    const renderer = new THREE.WebGLRenderer({canvas, antialias: true});
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    const resize = () => {
      const w = Math.max(300, canvas.clientWidth || wrap.clientWidth);
      const h = Math.max(300, canvas.clientHeight || (wrap.clientHeight - 52));
      camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h, false);
    };
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x8ea9c4);
    scene.fog = new THREE.Fog(0x9fb5c8, 35, 115);
    const camera = new THREE.PerspectiveCamera(54, 16 / 9, 0.1, 200);
    resize();

    scene.add(new THREE.HemisphereLight(0xdfe9f5, 0x4b4234, 0.85));
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.45);
    sun.position.set(22, 34, 24); scene.add(sun);

    const ext = new THREE.Group(); scene.add(ext); extRef = ext;
    const tav = new THREE.Group(); tav.visible = false; scene.add(tav); tavRef = tav;
    const gMesh = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), new THREE.MeshStandardMaterial({color: 0x4b5c3e, roughness: 0.95}));
    gMesh.rotation.x = -Math.PI / 2; ext.add(gMesh);
    const tFloor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshStandardMaterial({color: 0x4e3928, roughness: 0.9}));
    tFloor.rotation.x = -Math.PI / 2; tav.add(tFloor);
    tav.add(new THREE.PointLight(0xffb45a, 2.2, 18).translateY(3.4));

    const loader = new GLTFLoader();
    if (token) loader.setRequestHeader(authHeaders);
    const cache = new Map();
    const loadGltf = async id => {
      const rec = byId.get(id); if (!rec) return null;
      if (!cache.has(id)) cache.set(id, await loader.loadAsync(rec.url));
      return cache.get(id);
    };
    const placeProp = async (parent, id, x, z, ry = 0, sc = 1) => {
      const g = await loadGltf(id); if (!g) return null;
      const o = g.scene.clone(true); o.position.set(x, 0, z); o.rotation.y = ry; o.scale.setScalar(sc);
      parent.add(o); return o;
    };

    await Promise.all([
      placeProp(ext, 'slice:kenney-castle:gate', 0, 10, 0, 3.2),
      placeProp(ext, 'slice:kenney-castle:wall', -12, 10, 0, 3.2),
      placeProp(ext, 'slice:kenney-castle:wall', 12, 10, 0, 3.2),
      placeProp(ext, 'slice:quaternius-village:inn', 14.5, -3.5, -Math.PI / 2, 1.4),
      placeProp(ext, 'slice:quaternius-village:stable', -11, 22, Math.PI / 2, 1.3),
      placeProp(ext, 'slice:quaternius-village:well', 0, -2, 0, 1.2),
      placeProp(tav, 'slice:quaternius-village:barrel', -4.5, -3.5, 0, 1.1),
      placeProp(tav, 'slice:quaternius-village:bench-1', 2.4, -0.5, 0, 1.1),
    ]);

    const mixers = [], SADDLE = 0.62;
    const spawn = async (id, sc = 1, steed = false) => {
      const g = await loadGltf(id); if (!g) return null;
      const mesh = cloneSkeleton(g.scene); mesh.scale.setScalar(sc);
      const mixer = new THREE.AnimationMixer(mesh); mixers.push(mixer);
      const clips = g.animations ?? [];
      // Clips are chosen by name, never by position in the file: this horse's first clip is 'Death'.
      const find = names => names.map(n => clips.find(c => c.name === n)).find(Boolean) ?? null; let now = null;
      const gait = pace => { // metres a second: stand, walk or run, with the steps timed to the ground covered
        const kind = pace < 0.2 ? 'idle' : pace < (steed ? 4 : 2.6) ? 'walk' : 'run', clip = find({idle: ['human_male_idle', 'Idle'], walk: ['human_male_walk', 'Walk'], run: ['human_male_run', 'Run']}[kind]); if (!clip) return;
        if (now?.getClip() !== clip) { const next = mixer.clipAction(clip); next.reset().fadeIn(now ? 0.2 : 0).play(); now?.fadeOut(0.2); now = next; }
        now.timeScale = kind === 'idle' ? 1 : Math.max(0.6, Math.min(2.2, pace / (steed ? {walk: 1.3, run: 8.6} : {walk: 1.4, run: 4.2})[kind]));
      };
      gait(0);
      return {mesh, clips, mixer, gait, playing: () => now?.getClip().name ?? null, bones: name => mesh.getObjectByName(name)};
    };

    const knight = (await spawn('slice:g6-walk:g6_male_loadout', 1.0)) ?? (await spawn('slice:g6-walk:g6_male_guard_heavy', 1.0));
    const horse = await spawn('slice:quaternius-horse:quaternius_horse', 0.65, true);
    if (knight) scene.add(knight.mesh);
    if (horse) ext.add(horse.mesh);

    // In the saddle: the clips have no seated pose, so each leg is turned to sit astride (forward and out from the hip, down from the knee).
    const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
    const aim = (bone, child, dir) => { if (!bone || !child) return; bone.updateWorldMatrix(true, true); v1.setFromMatrixPosition(bone.matrixWorld); v2.setFromMatrixPosition(child.matrixWorld).sub(v1).normalize(); q1.setFromUnitVectors(v2, dir); bone.getWorldQuaternion(q2); q1.multiply(q2); bone.parent.getWorldQuaternion(q2); bone.quaternion.copy(q2.invert().multiply(q1)); };
    const sit = (rider, face) => { const turn = (x, y, z) => new THREE.Vector3(x, y, z).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), face); for (const [side, out] of [['L', 1], ['R', -1]]) { const [u, l, f] = ['leg_upper_', 'leg_lower_', 'foot_'].map(n => rider.bones(n + side)); aim(u, l, turn(out * 0.62, -0.5, 0.6)); aim(l, f, turn(out * 0.08, -1, -0.12)); } };
    const turnTo = (from, to, k) => { let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return from + d * k; };
    let hyaw = 0, face = yaw, pace = 0;

    // Other players here: a knight, their horse and a name over their head.
    const {startLive} = await import('./live-peers.js?v=2');
    const dolls = import('./paperdoll.js?v=4').catch(() => null);
    const nameplate = text => {
      const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d'); g.font = '600 44px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const wide = Math.min(500, g.measureText(text).width + 40); g.fillStyle = 'rgba(18,14,11,.72)'; g.fillRect(256 - wide / 2, 10, wide, 76); g.fillStyle = '#f3e7cc'; g.fillText(text, 256, 50, 480);
      const s = new THREE.Sprite(new THREE.SpriteMaterial({map: new THREE.CanvasTexture(c), depthTest: false, transparent: true})); s.scale.set(3.2, 0.6, 1); s.renderOrder = 9;
      s.userData.arms = async look => { const m = await dolls; if (!m || !look?.heraldry) return; g.clearRect(0, 0, 512, 96); const w2 = Math.min(500, wide + 80), left = 256 - w2 / 2; g.fillStyle = 'rgba(18,14,11,.72)'; g.fillRect(left, 10, w2, 76); m.drawArms(g, look.heraldry, left + 14, 16, 54, 64); g.fillStyle = '#f3e7cc'; g.fillText(text, 256 + 36, 50, 400); s.material.map.needsUpdate = true; };
      return s;
    };
    const joinPeer = async (id, name, look) => {
      const plate = nameplate(name), man = await spawn('slice:g6-walk:g6_male_loadout', 1.0), steed = await spawn('slice:quaternius-horse:quaternius_horse', 0.65, true), parts = [plate, man?.mesh, steed?.mesh].filter(Boolean);
      for (const o of parts) { o.visible = false; scene.add(o); }
      plate.userData.arms(look);
      return {
        dress: l => plate.userData.arms(l),
        update(p) {
          const show = p.zone === zone, [sx, sz, sy] = p.horse; plate.visible = show; plate.position.set(p.x, p.mounted ? 3.1 : 2.4, p.z);
          if (man) { man.mesh.visible = show; man.mesh.position.set(p.x, p.mounted ? SADDLE : 0, p.z); man.mesh.rotation.y = p.yaw; man.gait(p.mounted ? 0 : p.pace); if (p.mounted && show) sit(man, p.yaw); }
          if (steed) { steed.mesh.visible = zone === 'exterior'; steed.mesh.position.set(sx, 0, sz); steed.mesh.rotation.y = sy; steed.gait(p.mounted ? p.pace : 0); }
        },
        remove() { for (const o of parts) scene.remove(o); for (const m of [man?.mixer, steed?.mixer]) { m?.stopAllAction(); const i = mixers.indexOf(m); if (i >= 0) mixers.splice(i, 1); } plate.material.map.dispose(); plate.material.dispose(); },
      };
    };
    let live = null;

    const keys = {forward: false, back: false, left: false, right: false};
    const hud = document.createElement('div');
    hud.style.cssText = 'position:absolute;left:12px;right:12px;bottom:12px;z-index:18;display:flex;align-items:flex-end;justify-content:space-between;gap:8px;pointer-events:none';
    const pad = document.createElement('div');
    pad.style.cssText = 'display:grid;grid-template-columns:repeat(3,48px);grid-template-rows:repeat(2,48px);gap:4px;pointer-events:auto';
    const mkDir = (lbl, dir) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = lbl;
      b.style.cssText = 'min-width:48px;min-height:48px;border-radius:8px;border:1px solid #7d653c;background:rgba(28,23,17,.88);color:#efe5ce;font-weight:700;touch-action:none';
      const set = v => e => { e.preventDefault(); keys[dir] = v; };
      b.addEventListener('pointerdown', set(true)); b.addEventListener('pointerup', set(false)); b.addEventListener('pointerleave', set(false)); b.addEventListener('pointercancel', set(false));
      return b;
    };
    pad.append(document.createElement('span'), mkDir('\u2191', 'forward'), document.createElement('span'), mkDir('\u2190', 'left'), mkDir('\u2193', 'back'), mkDir('\u2192', 'right'));

    const acts = document.createElement('div');
    acts.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;pointer-events:auto';
    const mBtn = mkBtn('Mount (M)', false, () => {
      if (zone !== 'exterior') return;
      if (mounted) { mounted = false; px = hx + 1.2; }
      else if (Math.hypot(px - hx, pz - hz) <= 3.6) { mounted = true; px = hx; pz = hz; }
      mBtn.textContent = mounted ? 'Dismount (M)' : 'Mount (M)';
    });
    const doorBtn = mkBtn('Enter Tavern (E)', true, () => {
      if (zone === 'exterior' && Math.hypot(px - 11.5, pz - (-2.5)) <= 4.2) {
        if (mounted) { mounted = false; hx = 9.1; hz = -0.7; }
        zone = 'tavern'; px = 0; pz = 4.5; ext.visible = false; tav.visible = true; doorBtn.textContent = 'Leave Tavern (E)';
      } else if (zone === 'tavern') {
        zone = 'exterior'; px = 8.5; pz = -2.5; ext.visible = true; tav.visible = false; doorBtn.textContent = 'Enter Tavern (E)';
        onChanged?.();
      }
    });
    acts.append(mBtn, doorBtn);
    hud.append(pad, acts);
    wrap.append(hud);
    const liveNote = document.createElement('div'); liveNote.setAttribute('role', 'status'); liveNote.style.cssText = 'position:absolute;left:12px;top:64px;z-index:18;padding:4px 10px;border-radius:8px;background:rgba(18,14,11,.7);color:#f3e7cc;font:600 13px system-ui,sans-serif;pointer-events:none'; liveNote.hidden = true; wrap.append(liveNote);
    loading.remove();

    const km = {KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right'};
    const onKd = e => {
      if (e.code === 'Tab') { e.preventDefault(); if (!mapCtrl.isOpen()) openMapBtn.click(); return; }
      if (mapCtrl.isOpen()) return;
      if (km[e.code]) keys[km[e.code]] = true;
      if (e.code === 'KeyM') mBtn.click();
      if (e.code === 'KeyE') doorBtn.click();
    };
    const onKu = e => { if (km[e.code]) keys[km[e.code]] = false; };
    addEventListener('keydown', onKd); addEventListener('keyup', onKu); addEventListener('resize', resize);

    let raf = 0;
    const clock = new THREE.Clock();
    const tick = () => {
      if (!alive) return;
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, clock.getDelta());
      if (mapCtrl.isOpen()) return;
      const ix = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const iz = (keys.back ? 1 : 0) - (keys.forward ? 1 : 0);
      const mag = Math.hypot(ix, iz);
      pace = mag > 0.05 ? Math.min(mounted ? 8.6 : 4.2, pace + (mounted ? 7 : 8) * dt) : 0;
      if (mag > 0.05) {
        const sp = pace;
        const nx = ix / mag, nz = iz / mag;
        const cx = Math.max(-22, Math.min(22, px + nx * sp * dt));
        const cz = Math.max(zone === 'tavern' ? -5.2 : -15, Math.min(zone === 'tavern' ? 6.2 : 36, pz + nz * sp * dt));
        const hitsWall = zone === 'exterior' && cz > 8.6 && cz < 11.4 && (cx < -3.1 || cx > 3.1);
        if (!hitsWall && (cx !== px || cz !== pz)) { px = cx; pz = cz; } else pace = 0;
        yaw = Math.atan2(nx, nz);
        if (mounted && zone === 'exterior') { hx = px; hz = pz; }
      }
      face = turnTo(face, yaw, Math.min(1, 12 * dt)); if (mounted) hyaw = face;
      knight?.gait(mounted ? 0 : pace); horse?.gait(mounted ? pace : 0);
      if (knight) { knight.mesh.position.set(px, mounted ? SADDLE : 0, pz); knight.mesh.rotation.y = face; }
      if (horse) { horse.mesh.position.set(hx, 0, hz); horse.mesh.rotation.y = hyaw; }
      camera.position.lerp(new THREE.Vector3(px, zone === 'tavern' ? 4.8 : 5.4, pz + (zone === 'tavern' ? 7.5 : mounted ? 11.5 : 8.5)), 0.12);
      camera.lookAt(px, 1.3, pz);
      for (const m of mixers) m.update(dt);
      if (mounted && knight) sit(knight, face);
      live?.draw(); wrap.dataset.peers = JSON.stringify(live?.list() ?? []);
      wrap.dataset.gait = [knight?.playing(), horse?.playing()].join(' ');
      wrap.dataset.at = [zone, px.toFixed(1), pz.toFixed(1), mounted ? 'mounted' : 'foot'].join(' ');
      renderer.render(scene, camera);
    };
    live = startLive({
      send: body => api('/live/castle', body), join: joinPeer, onNote: text => { liveNote.textContent = text; liveNote.hidden = !text; },
      me: () => ({scene: 'basic', zone, x: px, z: pz, yaw: face, mounted, horse: [hx, hz, hyaw]}),
      onSlot: n => { if (zone === 'exterior' && !mounted && pace === 0) { px += n * 1.8; hx -= n * 3; } }, // two arrivals do not stand inside each other
      onBack: b => { if (b.zone === zone) { px = b.x; pz = b.z; if (mounted) { hx = px; hz = pz; } } },
    });
    tick();

    cleanup = () => {
      live.stop();
      cancelAnimationFrame(raf);
      removeEventListener('keydown', onKd); removeEventListener('keyup', onKu); removeEventListener('resize', resize);
      renderer.dispose();
    };
    return {destroy, context: tctx, mapController: mapCtrl, settlement};
  } catch (err) {
    const info = classifyTransitionError(err);
    destroy();
    onFallback2d?.(info.message);
    return {destroy: () => {}, fallback: info};
  }
}
