// LIVING-SCENE-ADAPTER-121 (DEV ONLY, PROVISIONAL):
// Consumes authoritative /settlement and /travel/scene payloads when present.
// Where Clive's local-only LIVING-KINGDOMS-118 / SANCTUARY-116 fields (`here.household`,
// `here.population`, `here.trend`, `companions`, `detached`, `lodging`) are not yet merged
// onto this branch, provides a CLEARLY LABELED isolated fixture matching the exact contract
// reported in mailbox #14 comments 7973551740 and 7975342269. Zero fake mutations.

export const LIVING_ADAPTER_VERSION = 1;
export const FIXTURE_NOTICE = 'ISOLATED FIXTURE — awaiting Clive LIVING-KINGDOMS-118 / SANCTUARY-116 handoff';

// Exact shape reported by Clive for Castle Delmont household & settlement scene contract.
export function isolatedDelmontFixture(hour = 12) {
  const onDuty = (start, end) => hour >= start && hour < end;
  return {
    source: 'fixture',
    fixtureNotice: FIXTURE_NOTICE,
    here: {
      placeId: 'region-5-p0-c0-f0-fort',
      name: 'Castle Delmont',
      kind: 'castle',
      population: 482,
      trend: 'growing', // 'growing' | 'steady' | 'declining'
      prosperity: 'steady',
      household: [
        {id: 'fx-castellan', name: 'SerAldric Voss', displayName: 'Ser Aldric Voss', post: 'castellan', role: 'Castellan', zone: 'great_hall', schedule: {start: 7, end: 21, label: '07:00–21:00'}, present: onDuty(7, 21), familyLink: 'Sworn officer of House Delmont', equipment: ['Mail Hauberk', 'Longsword', 'Westmark Tabard'], wagePerWeek: 3, trust: 62},
        {id: 'fx-steward', name: 'Maren Hale', displayName: 'Maren Hale', post: 'steward', role: 'Castle Steward', zone: 'great_hall', schedule: {start: 6, end: 22, label: '06:00–22:00'}, present: onDuty(6, 22), familyLink: 'Household clerk', equipment: ['Wool Gown', 'Ledger Ring'], wagePerWeek: 3, trust: 58},
        {id: 'fx-captain', name: 'Captain Rowan Ashford', displayName: 'Captain Garrick Reed', post: 'captain', role: 'Guard Captain', zone: 'courtyard', schedule: {start: 5, end: 23, label: '05:00–23:00'}, present: onDuty(5, 23), familyLink: 'Garrison veteran', equipment: ['Steel Kettle Helm', 'Poleaxe', 'Heater Shield'], wagePerWeek: 3, trust: 54},
        {id: 'fx-stablemaster', name: 'Bram Cooper', displayName: 'Bram Cooper', post: 'stablemaster', role: 'Stablemaster', zone: 'stables', schedule: {start: 6, end: 20, label: '06:00–20:00'}, present: onDuty(6, 20), familyLink: 'Delmont tenant kin', equipment: ['Leather Apron', 'Riding Crop'], wagePerWeek: 2, trust: 50},
        {id: 'fx-smith', name: 'Edda Ironhand', displayName: 'Edda Ironhand', post: 'smith', role: 'Master Smith', zone: 'smithy', schedule: {start: 7, end: 19, label: '07:00–19:00'}, present: onDuty(7, 19), familyLink: 'Westmark guildsmith', equipment: ['Heavy Apron', 'Forging Hammer'], wagePerWeek: 2, trust: 48},
      ],
    },
    companions: [
      {id: 'fx-comp-1', name: 'Ser Henrik', role: 'Sworn Shieldbearer', loyalty: 74, present: true, equipment: ['Gambeson', 'Round Shield', 'Arming Sword']},
    ],
    detached: [],
    lodging: {
      available: true,
      kinds: [
        {kind: 'castle_guest', label: 'Guest Chamber (Castle Delmont)', pricePerNight: 10, healthBonus: 8, trustRequired: 40, freeTrust: 60},
        {kind: 'inn', label: 'Delmont Tavern Bed', pricePerNight: 5, healthBonus: 5, trustRequired: 0, freeTrust: null},
        {kind: 'chapel', label: 'Castle Chapel Sanctuary', pricePerNight: 0, healthBonus: 3, trustRequired: 0, freeTrust: 0},
      ],
    },
  };
}

export function adaptLivingScene({travelScene = null, settlement = null, hour = 12} = {}) {
  const hasLiveHousehold = Boolean(travelScene?.here?.household?.length || settlement?.household?.length);
  const hasLiveLodging = Boolean(travelScene?.lodging || settlement?.lodging);
  if (!hasLiveHousehold && !hasLiveLodging) {
    return isolatedDelmontFixture(hour);
  }
  const here = travelScene?.here ?? {};
  return {
    source: 'live',
    fixtureNotice: null,
    here: {
      placeId: here.placeId ?? settlement?.place?.id ?? 'region-5-p0-c0-f0-fort',
      name: here.name ?? settlement?.place?.name ?? 'Castle Delmont',
      kind: here.kind ?? settlement?.place?.type ?? 'castle',
      population: here.population ?? settlement?.population ?? null,
      trend: here.trend ?? settlement?.trend ?? 'steady',
      prosperity: here.prosperity ?? settlement?.prosperity ?? 'steady',
      household: (here.household ?? settlement?.household ?? []).map(h => ({
        id: h.id,
        name: h.name,
        displayName: h.displayName ?? h.name,
        post: h.post ?? h.role ?? 'retainer',
        role: h.role ?? h.post ?? 'Household',
        zone: h.zone ?? (h.post === 'stablemaster' ? 'stables' : h.post === 'captain' ? 'courtyard' : 'great_hall'),
        schedule: h.schedule ?? null,
        present: h.present !== false,
        familyLink: h.familyLink ?? null,
        equipment: Array.isArray(h.equipment) ? h.equipment : [],
        wagePerWeek: h.wagePerWeek ?? null,
        trust: h.trust ?? null,
      })),
    },
    companions: Array.isArray(travelScene?.companions) ? travelScene.companions : [],
    detached: Array.isArray(travelScene?.detached) ? travelScene.detached : [],
    lodging: travelScene?.lodging ?? settlement?.lodging ?? null,
  };
}

export function presentHouseholdInZone(adapted, zone, hour = 12) {
  const list = adapted?.here?.household ?? [];
  return list.filter(h => {
    if (zone && h.zone !== zone) return false;
    if (h.present === false) return false;
    if (h.schedule && Number.isFinite(h.schedule.start) && Number.isFinite(h.schedule.end)) {
      return hour >= h.schedule.start && hour < h.schedule.end;
    }
    return true;
  });
}

// Every visible interaction either works or explains its exact prerequisite.
export function describeNpcActionAvailability(npc, {gold = 0, trust = null, hour = 12} = {}) {
  const actions = [];
  if (!npc) return actions;
  const effTrust = trust ?? npc.trust ?? 0;
  const onDuty = npc.present !== false && (!npc.schedule || (hour >= npc.schedule.start && hour < npc.schedule.end));
  if (!onDuty) {
    actions.push({id: 'unavailable', label: 'Unavailable', allowed: false, reason: `${npc.displayName ?? npc.name} is off duty (schedule ${npc.schedule?.label ?? 'unavailable'}).`});
    return actions;
  }
  actions.push({id: 'talk', label: `Speak with ${npc.displayName ?? npc.name}`, allowed: true, reason: null});
  if (npc.post === 'steward' || npc.post === 'castellan') {
    const free = effTrust >= 60;
    const paid = effTrust >= 40 && gold >= 10;
    actions.push({
      id: 'request-lodging',
      label: free ? 'Request Guest Chamber (Free · Trusted)' : 'Request Guest Chamber (10g)',
      allowed: free || paid,
      reason: free || paid ? null : (effTrust < 40 ? `Requires trust 40+ with ${npc.displayName ?? npc.name} (currently ${effTrust}).` : `Requires 10 gold for a castle guest chamber (you have ${gold}g).`),
    });
  }
  if (npc.post === 'smith') {
    actions.push({
      id: 'smith-trade',
      label: 'Inspect Armor & Repairs',
      allowed: true,
      reason: null,
    });
  }
  if (npc.post === 'captain' || npc.post === 'castellan') {
    actions.push({
      id: 'muster-info',
      label: 'Review Garrison & Missions',
      allowed: true,
      reason: null,
    });
  }
  if (npc.post === 'stablemaster') {
    actions.push({
      id: 'stable-care',
      label: 'Tend Mount & Check Stables',
      allowed: true,
      reason: null,
    });
  }
  return actions;
}
