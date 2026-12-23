// DELMONT-PLAYABLE-70 (DEV ONLY, PROVISIONAL): pure gameplay, collision, mounting, trigger-zone,
// animation-clip, companion-follow, and objective logic for /dev/slice/delmont.html.
// Zero DOM or Three.js dependencies so Node unit tests exercise the exact runtime state machine.

export const PLACE_ID = 'region-5-p0-c0-f0-fort';
export const PROVISIONAL_STAMP =
  'PROVISIONAL — private Delmont playable vertical slice (dev only; unapproved candidate assets)';

export const MODELS = Object.freeze({
  knight: 'slice:g6-walk:g6_male_guard_heavy',
  knightFallback: 'slice:quaternius-knight:quaternius_knight',
  horse: 'slice:quaternius-horse:quaternius_horse',
  npcMale: 'slice:g6-walk:g6_male_villager_a',
  npcFemale: 'slice:g6-walk:g6_female_villager_a',
  castleGate: 'slice:kenney-castle:gate',
  castleWall: 'slice:kenney-castle:wall',
  castleTowerBase: 'slice:kenney-castle:tower-base',
  castleTowerTop: 'slice:kenney-castle:tower-top',
  castleBanner: 'slice:kenney-castle:flag-banner-long',
  castleBridge: 'slice:kenney-castle:bridge-straight',
  treeLarge: 'slice:kenney-castle:tree-large',
  tavern: 'slice:quaternius-village:inn',
  stable: 'slice:quaternius-village:stable',
  house: 'slice:quaternius-village:house-1',
  well: 'slice:quaternius-village:well',
  barrel: 'slice:quaternius-village:barrel',
  bench: 'slice:quaternius-village:bench-1',
  crate: 'slice:quaternius-village:crate',
  cart: 'slice:quaternius-village:cart',
});

export const SPEEDS = Object.freeze({foot: 4.2, sprint: 7.2, mounted: 8.6, gallop: 12.2, companion: 4.5});
export const INTERACT_RADIUS = Object.freeze({mount: 3.4, tavernDoor: 3.8, hallDoor: 3.8, smithyDoor: 3.6, npc: 3.2, exitDoor: 3.0});
export const TAVERN_HOURS = Object.freeze({open: 6, close: 23, label: '06:00\u201323:00'});
export const isTavernOpenHour = h => Number.isFinite(h) && h >= TAVERN_HOURS.open && h < TAVERN_HOURS.close;

// Exterior coordinates (metres):
//   Approach road z = +34 -> +10; Castle Delmont gatehouse wall at z = 10 (open archway x in [-3.1, +3.1])
//   Courtyard z = +9 -> -14; Tavern door at (11.5, -2.5); Horse tethered initially on approach road (-3.5, 25)
export const ANCHORS = Object.freeze({
  playerStart: {x: 0, z: 30},
  horseStart: {x: -3.2, z: 24.5},
  gateLineZ: 10,
  gateHalfWidth: 3.1,
  tavernDoor: {x: 11.5, z: -2.5},
  greatHallDoor: {x: 0, z: -13.2},
  smithyDoor: {x: -11.5, z: -3.5},
  stableDoor: {x: -9.5, z: 22},
  watchRuin: {x: 11.5, z: 24},
  marketStand: {x: 6.5, z: 2.5},
  roadEncounter: {x: 2.6, z: 26.5},
  courtyardReturn: {x: 8.5, z: -2.5},
  hallReturn: {x: 0, z: -10.5},
  hallSpawn: {x: 0, z: 4.8},
  hallExit: {x: 0, z: 6.0},
  hallNpcSpots: [
    {x: -2.2, z: -2.5},
    {x: 2.2, z: -2.5},
    {x: 0, z: -3.8},
  ],
  tavernSpawn: {x: 0, z: 4.5},
  tavernExit: {x: 0, z: 5.8},
  tavernNpcSpots: [
    {x: -2.4, z: -1.5},
    {x: 2.2, z: -1.8},
    {x: 0.2, z: -3.2},
  ],
});

// Data-driven Delmont vertical slice enterable sites (LIVING-LOCATIONS-74)
export const SLICE_LOCATIONS = Object.freeze([
  {id: 'delmont-tavern', kind: 'tavern', name: 'Delmont Tavern', anchor: ANCHORS.tavernDoor, radius: INTERACT_RADIUS.tavernDoor, hours: {open: 6, close: 23, label: '06:00\u201323:00'}},
  {id: 'civic:keep', kind: 'great_hall', name: 'Castle Delmont Great Hall', anchor: ANCHORS.greatHallDoor, radius: INTERACT_RADIUS.hallDoor, hours: {open: 6, close: 22, label: '06:00\u201322:00'}},
  {id: 'delmont-smithy', kind: 'smithy', name: 'Castle Smithy & Armourer', anchor: ANCHORS.smithyDoor, radius: INTERACT_RADIUS.smithyDoor, hours: {open: 7, close: 19, label: '07:00\u201319:00'}},
  {id: 'civic:stable', kind: 'stable', name: 'Castle Delmont Stables', anchor: ANCHORS.stableDoor, radius: 3.6, hours: {open: 6, close: 20, label: '06:00\u201320:00'}},
  {id: 'delmont-watch-ruin', kind: 'abandoned', name: 'Abandoned Watch-Ruin', anchor: ANCHORS.watchRuin, radius: 3.8, hours: null},
]);

// Axis-aligned wall colliders [minX, maxX, minZ, maxZ] in exterior zone
export const EXTERIOR_COLLIDERS = Object.freeze([
  [-26, -3.1, 8.6, 11.4], // West curtain wall (stops at gate archway)
  [3.1, 26, 8.6, 11.4],   // East curtain wall (stops at gate archway)
  [-26, -24, -18, 10],    // West flank wall
  [24, 26, -18, 10],      // East flank wall
  [-26, 26, -18, -16],    // North keep back wall
]);

export const BOUNDS = Object.freeze({
  exterior: {minX: -22, maxX: 22, minZ: -15, maxZ: 46},
  tavern: {minX: -6.2, maxX: 6.2, minZ: -5.2, maxZ: 6.2},
  great_hall: {minX: -7.2, maxX: 7.2, minZ: -6.2, maxZ: 6.6},
});

export function createSliceState({hour = 12} = {}) {
  return {
    zone: 'exterior', // 'exterior' | 'tavern' | 'great_hall'
    hour,
    tavern: {open: isTavernOpenHour(hour), hoursLabel: TAVERN_HOURS.label, closedReason: isTavernOpenHour(hour) ? null : `Delmont Tavern is closed for the night (open ${TAVERN_HOURS.label}; reopens at 06:00).`, keeperId: null},
    player: {x: ANCHORS.playerStart.x, z: ANCHORS.playerStart.z, yaw: Math.PI, moving: false},
    horse: {x: ANCHORS.horseStart.x, z: ANCHORS.horseStart.z, yaw: Math.PI, mounted: false},
    companion: null, // {id, name, role, x, z, yaw, moving}
    npcs: [],        // [{id, name, role, isKeeper, x, z, yaw, talked, recruited}]
    roadEncounter: null, // authoritative GET /exploration pending encounter {contact, name, kind, place, x, z}
    milestones: {
      equipped: false,
      mounted: false,
      enteredGate: false,
      enteredTavern: false,
      spokeNpc: false,
      traded: false,
      recruited: false,
      leftWithCompanion: false,
      returnedToRoad: false,
      resolvedEncounter: false,
    },
    activeNpcId: null,
  };
}

export function setTavernSchedule(st, {hour = st.hour, open, closedReason = null, keeperId = null} = {}) {
  st.hour = hour;
  const isOpen = open !== undefined ? !!open : isTavernOpenHour(hour);
  st.tavern = {
    open: isOpen,
    hoursLabel: TAVERN_HOURS.label,
    closedReason: isOpen ? null : (closedReason ?? `Delmont Tavern is closed for the night (open ${TAVERN_HOURS.label}; reopens at 06:00).`),
    keeperId: keeperId ?? st.tavern?.keeperId ?? null,
  };
  return st.tavern;
}

export function dist2D(a, b) {
  return Math.hypot((a.x ?? 0) - (b.x ?? 0), (a.z ?? 0) - (b.z ?? 0));
}

function hitsCollider(x, z, r, colliders) {
  for (const [minX, maxX, minZ, maxZ] of colliders) {
    if (x + r > minX && x - r < maxX && z + r > minZ && z - r < maxZ) return true;
  }
  return false;
}

export function stepMovement(st, input, dt) {
  const step = Math.min(0.1, Math.max(0, dt || 0));
  const ix = (input?.right ? 1 : 0) - (input?.left ? 1 : 0) + (input?.dx ?? 0);
  const iz = (input?.back ? 1 : 0) - (input?.forward ? 1 : 0) + (input?.dz ?? 0);
  const mag = Math.hypot(ix, iz);
  const speed = st.horse.mounted
    ? (input?.sprint ? SPEEDS.gallop : SPEEDS.mounted)
    : (input?.sprint ? SPEEDS.sprint : SPEEDS.foot);
  const b = BOUNDS[st.zone] ?? BOUNDS.exterior;
  const colliders = st.zone === 'exterior' ? EXTERIOR_COLLIDERS : [];
  const radius = st.horse.mounted ? 0.85 : 0.55;

  if (mag > 0.05 && step > 0) {
    const nx = ix / Math.max(1, mag), nz = iz / Math.max(1, mag);
    const candX = Math.max(b.minX, Math.min(b.maxX, st.player.x + nx * speed * step));
    const candZ = Math.max(b.minZ, Math.min(b.maxZ, st.player.z + nz * speed * step));
    if (!hitsCollider(candX, st.player.z, radius, colliders)) st.player.x = candX;
    if (!hitsCollider(st.player.x, candZ, radius, colliders)) st.player.z = candZ;
    st.player.yaw = Math.atan2(nx, nz);
    st.player.moving = true;
  } else {
    st.player.moving = false;
  }

  if (st.horse.mounted && st.zone === 'exterior') {
    st.horse.x = st.player.x;
    st.horse.z = st.player.z;
    st.horse.yaw = st.player.yaw;
  }

  // Gate milestone: crossed north of gatehouse wall inside courtyard
  if (st.zone === 'exterior' && st.player.z < ANCHORS.gateLineZ - 0.5) {
    st.milestones.enteredGate = true;
  }

  // Companion follows at trailing offset (2.1m behind player)
  if (st.companion) {
    const d = dist2D(st.companion, st.player);
    if (d > 2.1 && step > 0) {
      const dx = (st.player.x - st.companion.x) / d;
      const dz = (st.player.z - st.companion.z) / d;
      const move = Math.min(d - 1.9, (st.horse.mounted ? SPEEDS.mounted * 0.92 : SPEEDS.companion) * step);
      st.companion.x += dx * move;
      st.companion.z += dz * move;
      st.companion.yaw = Math.atan2(dx, dz);
      st.companion.moving = true;
    } else {
      st.companion.moving = false;
    }
  }

  // Final milestone: left tavern back to courtyard/road with recruited companion following
  if (st.zone === 'exterior' && st.companion && st.milestones.recruited && st.milestones.enteredTavern) {
    st.milestones.leftWithCompanion = true;
  }
  // Returned to forest approach road south of gatehouse after entering Castle Delmont
  if (st.zone === 'exterior' && st.milestones.enteredTavern && st.player.z > ANCHORS.gateLineZ + 3.5) {
    st.milestones.returnedToRoad = true;
  }
  return st;
}

export function toggleMount(st) {
  if (st.zone !== 'exterior') return {ok: false, reason: 'Dismount or go outside to ride your horse.'};
  if (st.horse.mounted) {
    st.horse.mounted = false;
    st.player.x = Math.min(BOUNDS.exterior.maxX, st.horse.x + 1.2);
    return {ok: true, mounted: false};
  }
  if (dist2D(st.player, st.horse) > INTERACT_RADIUS.mount) {
    return {ok: false, reason: 'Walk closer to your horse to mount.'};
  }
  st.horse.mounted = true;
  st.player.x = st.horse.x;
  st.player.z = st.horse.z;
  st.milestones.mounted = true;
  return {ok: true, mounted: true};
}

export function enterTavern(st) {
  if (st.zone !== 'exterior') return {ok: false, reason: 'Already inside the tavern.'};
  if (dist2D(st.player, ANCHORS.tavernDoor) > INTERACT_RADIUS.tavernDoor) {
    return {ok: false, reason: 'Approach the tavern door in Castle Delmont courtyard first.'};
  }
  if (st.tavern && !st.tavern.open) {
    return {ok: false, closed: true, reason: st.tavern.closedReason ?? `Delmont Tavern is closed (open ${TAVERN_HOURS.label}).`};
  }
  if (st.horse.mounted) {
    // Hitch horse cleanly outside tavern door
    st.horse.mounted = false;
    st.horse.x = ANCHORS.tavernDoor.x - 2.4;
    st.horse.z = ANCHORS.tavernDoor.z + 1.8;
  }
  st.zone = 'tavern';
  st.player.x = ANCHORS.tavernSpawn.x;
  st.player.z = ANCHORS.tavernSpawn.z;
  st.player.yaw = Math.PI;
  st.milestones.enteredTavern = true;
  if (st.companion) {
    st.companion.x = st.player.x + 1.2;
    st.companion.z = st.player.z + 0.6;
  }
  return {ok: true, zone: 'tavern'};
}

export function enterGreatHall(st) {
  if (st.zone !== 'exterior') return {ok: false, reason: 'Return to the courtyard first.'};
  if (dist2D(st.player, ANCHORS.greatHallDoor) > INTERACT_RADIUS.hallDoor) {
    return {ok: false, reason: 'Approach the Great Hall doors across the courtyard first.'};
  }
  if (st.horse.mounted) {
    st.horse.mounted = false;
    st.horse.x = ANCHORS.greatHallDoor.x - 2.6;
    st.horse.z = ANCHORS.greatHallDoor.z + 2.4;
  }
  st.zone = 'great_hall';
  st.player.x = ANCHORS.hallSpawn.x;
  st.player.z = ANCHORS.hallSpawn.z;
  st.player.yaw = Math.PI;
  if (st.companion) {
    st.companion.x = st.player.x + 1.2;
    st.companion.z = st.player.z + 0.6;
  }
  return {ok: true, zone: 'great_hall'};
}

export function exitGreatHall(st) {
  if (st.zone !== 'great_hall') return {ok: false, reason: 'Not inside the Great Hall.'};
  st.zone = 'exterior';
  st.player.x = ANCHORS.hallReturn.x;
  st.player.z = ANCHORS.hallReturn.z;
  st.player.yaw = 0;
  if (st.companion) {
    st.companion.x = ANCHORS.hallReturn.x + 1.4;
    st.companion.z = ANCHORS.hallReturn.z + 0.5;
  }
  return {ok: true, zone: 'exterior'};
}

export function exitTavern(st) {
  if (st.zone !== 'tavern') return {ok: false, reason: 'Not inside the tavern.'};
  st.zone = 'exterior';
  st.player.x = ANCHORS.courtyardReturn.x;
  st.player.z = ANCHORS.courtyardReturn.z;
  st.player.yaw = -Math.PI / 2;
  if (st.companion) {
    st.companion.x = ANCHORS.courtyardReturn.x + 1.5;
    st.companion.z = ANCHORS.courtyardReturn.z + 0.5;
    if (st.milestones.recruited) st.milestones.leftWithCompanion = true;
  }
  return {ok: true, zone: 'exterior'};
}

export function bindCompanion(st, npc) {
  if (!npc?.id) return null;
  st.milestones.recruited = true;
  st.companion = {
    id: npc.id,
    name: npc.name ?? 'Companion',
    role: npc.role ?? 'Retainer',
    x: st.player.x + 1.4,
    z: st.player.z + 0.8,
    yaw: st.player.yaw,
    moving: false,
  };
  for (const n of st.npcs) if (n.id === npc.id) n.recruited = true;
  return st.companion;
}

export function nearbyInteraction(st) {
  if (st.zone === 'exterior') {
    if (dist2D(st.player, ANCHORS.tavernDoor) <= INTERACT_RADIUS.tavernDoor) {
      if (st.tavern && !st.tavern.open) {
        return {kind: 'tavern-closed', label: `Delmont Tavern Closed (Open ${st.tavern.hoursLabel})`, reason: st.tavern.closedReason};
      }
      return {kind: 'enter-tavern', label: 'Enter Delmont Tavern'};
    }
    // Check other data-driven Delmont vertical slice locations (great hall, smithy, stables, abandoned watch-ruin)
    for (const loc of SLICE_LOCATIONS) {
      if (loc.kind === 'tavern') continue;
      if (dist2D(st.player, loc.anchor) <= loc.radius) {
        const open = !loc.hours || (Number.isFinite(st.hour) && st.hour >= loc.hours.open && st.hour < loc.hours.close);
        if (!open) return {kind: 'location-closed', location: loc, label: `${loc.name} Closed (Open ${loc.hours.label})`, reason: `${loc.name} is closed (open ${loc.hours.label}).`};
        if (loc.kind === 'great_hall') return {kind: 'enter-hall', location: loc, label: 'Enter Castle Delmont Great Hall'};
        return {kind: 'inspect-location', location: loc, label: loc.kind === 'abandoned' ? `Explore ${loc.name}` : `Visit ${loc.name}`};
      }
    }
    // Authoritative road encounter on the forest approach road (only when server exploration.encounter exists)
    if (st.roadEncounter && dist2D(st.player, st.roadEncounter) <= 4.2) {
      return {kind: 'road-encounter', encounter: st.roadEncounter, label: `Approach ${st.roadEncounter.name} (${st.roadEncounter.kind})`};
    }
    // Courtyard market stand for authoritative /trade
    if (dist2D(st.player, ANCHORS.marketStand) <= 3.4) {
      return {kind: 'open-trade', label: 'Trade at Delmont Market (/trade)'};
    }
    if (st.horse.mounted) return {kind: 'dismount-horse', label: 'Dismount Horse'};
    if (dist2D(st.player, st.horse) <= INTERACT_RADIUS.mount) {
      return {kind: 'mount-horse', label: 'Mount Horse'};
    }
    return null;
  }
  if (st.zone === 'great_hall') {
    if (dist2D(st.player, ANCHORS.hallExit) <= INTERACT_RADIUS.exitDoor) {
      return {kind: 'exit-hall', label: 'Return to Courtyard'};
    }
    return {kind: 'hall-household', label: 'Speak with Castle Household'};
  }
  // Inside tavern: check NPCs first, then exit door
  let best = null, bestD = Infinity;
  for (const n of st.npcs) {
    if (n.recruited) continue;
    const d = dist2D(st.player, n);
    if (d <= INTERACT_RADIUS.npc && d < bestD) { best = n; bestD = d; }
  }
  if (best) return {kind: 'talk-npc', npc: best, label: best.isKeeper ? `Speak with Innkeeper ${best.name}` : `Speak with ${best.name}`};
  if (dist2D(st.player, ANCHORS.tavernExit) <= INTERACT_RADIUS.exitDoor) {
    return {kind: 'exit-tavern', label: st.companion ? `Leave Tavern with ${st.companion.name}` : 'Leave Tavern'};
  }
  return null;
}

// Match real clip names present in verified GLBs (g6-walk / quaternius_horse / quaternius_knight)
export function selectAnimationClip(availableClips, desired) {
  const list = Array.isArray(availableClips) ? availableClips : [];
  if (!list.length) return null;
  const patterns = {
    walk: [/walk(?!slow)/i, /walk/i, /run/i],
    run: [/run/i, /walk/i],
    idle: [/idle/i, /stand/i, /pray/i],
    mounted: [/idle/i, /sit/i, /pray/i],
  }[desired] ?? [/idle/i];
  for (const pat of patterns) {
    const hit = list.find(n => pat.test(n));
    if (hit) return hit;
  }
  return list[0];
}

export function objectivesOf(st) {
  const m = st.milestones;
  return [
    {id: 'equipped', label: 'Equip gear in Wardrobe', done: !!m.equipped},
    {id: 'mounted', label: 'Mount your horse', done: !!m.mounted},
    {id: 'enteredGate', label: 'Pass through Castle Delmont gates', done: !!m.enteredGate},
    {id: 'enteredTavern', label: 'Enter the Tavern', done: !!m.enteredTavern},
    {id: 'spokeNpc', label: 'Speak with an NPC inside', done: !!m.spokeNpc},
    {id: 'recruited', label: 'Recruit companion (persisted)', done: !!m.recruited},
    {id: 'leftWithCompanion', label: 'Leave tavern with companion', done: !!m.leftWithCompanion},
  ];
}

// Extended CINEMATIC-DELMONT-128 vertical slice loop milestones (includes trade & road encounter)
export function cinematicLoopOf(st) {
  const m = st.milestones;
  return [
    ...objectivesOf(st),
    {id: 'traded', label: 'Trade goods at Delmont (/trade)', done: !!m.traded},
    {id: 'returnedToRoad', label: 'Return to forest road', done: !!m.returnedToRoad},
    {id: 'resolvedEncounter', label: 'Resolve road encounter (/road-encounter)', done: !!m.resolvedEncounter},
  ];
}
