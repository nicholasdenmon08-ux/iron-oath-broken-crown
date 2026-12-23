// LIVING-LOCATIONS-74: Data-driven Location Encounter Contract for every enterable location.
// Extends TAVERN-KEEPER-72 and TAVERN-MIDNIGHT-73 via declarative LOCATION_TEMPLATES rather than
// bespoke per-room code. Driven by location type, authoritative local time, persistent NPC duties,
// kingdom/realm, reputation, relationships, and real non-concealed world events.
import {createHash} from 'node:crypto';
import {hourOf, TAVERN_HOURS, LATE_NIGHT_HOURS} from './npc-schedule.js';
import {hiddenHeirs} from './heir-privacy.js';
import {displayName} from './npc-identity.js';
import {conversationAccess} from './conversation-access.js';
import {rememberMeeting, socialTrust} from './social-memory.js';
import {transferGold} from './integration.js';
import {issue} from './engine.js';
import {catalog} from './catalog.js';
import {KINGDOM_MOTIFS, buildMidnightStory} from './tavern-midnight.js';

export const LOCATION_ENCOUNTER_VERSION = 1;
const hash = s => createHash('sha1').update(String(s)).digest().readUInt32BE(0) / 2 ** 32;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const isIll = a => !a || (a.health ?? 100) < 35 || a.injured === true || (a.wounds ?? 0) > 2;

export const LOCATION_TEMPLATES = Object.freeze({
  tavern: {
    staffed: true, mayBeEmpty: false,
    hours: {open: TAVERN_HOURS.open, close: TAVERN_HOURS.close, label: '06:00\u201323:00'},
    specialWindow: {start: LATE_NIGHT_HOURS.start, end: LATE_NIGHT_HOURS.end, label: '21:00\u201323:00'},
    dutyCallings: ['innkeeper', 'household', 'merchant'],
    dutyTitle: 'Innkeeper', substituteTitle: 'Duty Substitute Innkeeper',
    offerKind: 'story', missionCategory: 'exploration', costGold: 2, prerequisite: null,
    storyPrompt: 'hearth tidings and travellers\u2019 rumors',
  },
  smithy: {
    staffed: true, mayBeEmpty: false,
    hours: {open: 7, close: 19, label: '07:00\u201319:00'},
    specialWindow: null,
    dutyCallings: ['artisan', 'miner'],
    dutyTitle: 'Master Smith', substituteTitle: 'Journeyman on Forge Duty',
    offerKind: 'trade', tradeGood: 'food', tradeQty: 8, costGold: 8,
    missionCategory: 'commerce', prerequisite: null,
    storyPrompt: 'iron shortages, ore veins, and guild commissions',
  },
  chapel: {
    staffed: true, mayBeEmpty: false,
    hours: {open: 5, close: 21, label: '05:00\u201321:00'},
    specialWindow: {start: 5, end: 8, label: '05:00\u201308:00 Dawn Vigil'},
    dutyCallings: ['clergy', 'seer', 'physician'],
    dutyTitle: 'Chapel Keeper', substituteTitle: 'Lay Warden on Duty',
    offerKind: 'mission', missionCategory: 'religion', costGold: 4, prerequisite: null,
    storyPrompt: 'parish chronicles, vows, and relief work',
  },
  library: {
    staffed: true, mayBeEmpty: false,
    hours: {open: 8, close: 21, label: '08:00\u201321:00'},
    specialWindow: {start: 18, end: 21, label: '18:00\u201321:00 Evening Reading'},
    dutyCallings: ['scholar', 'sorcerer', 'clergy'],
    dutyTitle: 'Archivist', substituteTitle: 'Clerk on Stack Duty',
    offerKind: 'discovery', missionCategory: 'exploration', costGold: 3, prerequisite: null,
    storyPrompt: 'sealed folios, old charters, and regional histories',
  },
  barracks: {
    staffed: true, mayBeEmpty: false,
    hours: {open: 6, close: 22, label: '06:00\u201322:00'},
    specialWindow: {start: 19, end: 22, label: '19:00\u201322:00 Night Watch Relief'},
    dutyCallings: ['soldier', 'swordsman'],
    dutyTitle: 'Watch Sergeant', substituteTitle: 'Corporal of the Watch',
    offerKind: 'recruit', recruitTroops: 2, costGold: 14,
    missionCategory: 'military', prerequisite: null,
    storyPrompt: 'road patrols, border sightings, and muster rolls',
  },
  keep: {
    staffed: true, mayBeEmpty: false,
    hours: {open: 8, close: 20, label: '08:00\u201320:00'},
    specialWindow: {start: 14, end: 18, label: '14:00\u201318:00 Court Audience'},
    dutyCallings: ['diplomat', 'household', 'soldier'],
    dutyTitle: 'Keep Steward', substituteTitle: 'Acting Castellan',
    offerKind: 'intrigue', missionCategory: 'espionage', costGold: 8,
    prerequisite: {minRank: 1, minRenown: 10, minTrust: 55},
    storyPrompt: 'court dispatches, oaths, and whispered alliances',
  },
  hall: {
    staffed: true, mayBeEmpty: false,
    hours: {open: 8, close: 20, label: '08:00\u201320:00'},
    specialWindow: {start: 12, end: 17, label: '12:00\u201317:00 Petitions'},
    dutyCallings: ['diplomat', 'household', 'scholar'],
    dutyTitle: 'Hall Bailiff', substituteTitle: 'Deputy Bailiff',
    offerKind: 'mission', missionCategory: 'diplomacy', costGold: 5, prerequisite: null,
    storyPrompt: 'petitions, tax tallies, and fealty disputes',
  },
  stable: {
    staffed: true, mayBeEmpty: false,
    hours: {open: 6, close: 20, label: '06:00\u201320:00'},
    specialWindow: null,
    dutyCallings: ['explorer', 'soldier', 'farmer'],
    dutyTitle: 'Master of Horse', substituteTitle: 'Ostler on Duty',
    offerKind: 'mission', missionCategory: 'exploration', costGold: 5, prerequisite: null,
    storyPrompt: 'road conditions, couriers, and mount readiness',
  },
  house: {
    staffed: false, mayBeEmpty: true,
    hours: null, specialWindow: null,
    dutyCallings: [], dutyTitle: null, substituteTitle: null,
    offerKind: null, missionCategory: null, costGold: 0, prerequisite: null,
    storyPrompt: 'quiet domestic life',
  },
  abandoned: {
    staffed: false, mayBeEmpty: true,
    hours: null, specialWindow: {start: 20, end: 24, label: '20:00\u201324:00 Dusk & Night Watch'},
    dutyCallings: [], dutyTitle: null, substituteTitle: null,
    offerKind: 'discovery', missionCategory: 'exploration', costGold: 0, prerequisite: null,
    storyPrompt: 'weathered stonework, forgotten markers, and quiet salvage',
  },
  wilderness: {
    staffed: false, mayBeEmpty: true,
    hours: null, specialWindow: {start: 5, end: 8, label: '05:00\u201308:00 First Light Tracking'},
    dutyCallings: [], dutyTitle: null, substituteTitle: null,
    offerKind: 'discovery', missionCategory: 'exploration', costGold: 0, prerequisite: null,
    storyPrompt: 'game trails, boundary stones, and unmapped crossings',
  },
});

export function isLocationOpen(kind, hour) {
  const tpl = LOCATION_TEMPLATES[kind];
  if (!tpl) return false;
  if (!tpl.hours) return true;
  return Number.isFinite(hour) && hour >= tpl.hours.open && hour < tpl.hours.close;
}

export function isSpecialWindow(kind, hour) {
  const sw = LOCATION_TEMPLATES[kind]?.specialWindow;
  if (!sw || !Number.isFinite(hour)) return false;
  return hour >= sw.start && hour < sw.end;
}

function kingdomKey(region) {
  const k = String(region?.culture ?? region?.name ?? region?.id ?? '').toLowerCase();
  for (const name of Object.keys(KINGDOM_MOTIFS)) if (k.includes(name)) return name;
  return 'westmark';
}

// Deterministic duty coverage for any staffed venue using ONLY existing listed living adult NPCs.
export function resolveLocationDuty(w, place, people, kind, {hour = hourOf(w), occupants = [], hidden = new Set()} = {}) {
  const tpl = LOCATION_TEMPLATES[kind];
  if (!tpl) throw Error('Unknown location kind: ' + kind);
  const open = isLocationOpen(kind, hour);
  if (!tpl.staffed) {
    return {
      staffed: false, mayBeEmpty: tpl.mayBeEmpty, open: true, status: 'open',
      hoursLabel: 'Always accessible', closedReason: null, keeper: null,
    };
  }
  const preferred = new Set(tpl.dutyCallings);
  const occIds = new Set((occupants ?? []).map(o => o.id));
  const roster = [];
  for (const p of people ?? []) {
    const a = w.actors?.[p.id];
    if (!a || !a.alive || p.kind !== 'npc' || hidden.has(p.id) || (a.age ?? 0) < 18 || a.provisionalAge) continue;
    const callings = [...(p.professions ?? []), p.schedule?.calling, p.duty?.calling].filter(Boolean);
    const matchesCalling = callings.some(c => preferred.has(c));
    const inRoom = occIds.has(p.id);
    const tier = inRoom && matchesCalling ? 0 : (matchesCalling ? 1 : (inRoom ? 2 : (p.resident ? 3 : 4)));
    const available = !!p.present && !isIll(a);
    if (!p.resident && !p.present) continue;
    roster.push({p, a, tier, available, key: hash(`${place.id}:duty:${kind}:${p.id}`)});
  }
  roster.sort((x, y) => x.tier - y.tier || x.key - y.key);
  let keeper = null;
  if (roster.length) {
    const primary = roster[0];
    if (primary.available) {
      keeper = {id: primary.p.id, name: primary.p.name, role: tpl.dutyTitle, substitute: false, onDuty: open};
    } else {
      const sub = roster.find(x => x.available);
      if (sub) {
        keeper = {id: sub.p.id, name: sub.p.name, role: tpl.substituteTitle, substitute: true, primaryName: primary.p.name, onDuty: open};
      }
    }
  }
  const name = place.name ?? kind;
  const closedReason = !open
    ? `Closed at this hour (open ${tpl.hours.label}; reopens at ${String(tpl.hours.open).padStart(2, '0')}:00).`
    : (!keeper ? `Temporarily unattended: no adult resident of ${name} is available for duty.` : null);
  return {
    staffed: true, mayBeEmpty: tpl.mayBeEmpty,
    open: open && !!keeper,
    scheduledOpen: open,
    status: open && keeper ? 'open' : (open ? 'unattended' : 'closed'),
    hoursLabel: tpl.hours.label,
    closedReason,
    keeper,
  };
}

function locationDiscoveryStory(w, viewerId, place, kind, buildingName) {
  const region = w.regions?.[place.region] ?? {};
  const motif = KINGDOM_MOTIFS[kingdomKey(region)];
  const tpl = LOCATION_TEMPLATES[kind];
  const idx = Math.floor(hash(`loc-story:${place.id}:${kind}:${w.day}`) * motif.rumors.length);
  if (kind === 'abandoned' || kind === 'wilderness') {
    return {
      attribution: 'discovery',
      sourceLabel: `Field Observation (${buildingName}, ${region.name ?? place.name})`,
      title: `Signs in ${buildingName}`,
      text: `Amid ${tpl.storyPrompt}, you notice fresh traces: ${motif.rumors[idx]}`,
    };
  }
  return {
    attribution: 'rumor',
    sourceLabel: `Local Word (${buildingName}, ${region.name ?? place.name})`,
    title: `${buildingName} word`,
    text: `Around ${tpl.storyPrompt}: ${motif.rumors[idx]}`,
  };
}

function prerequisiteReason(tpl, viewer, trust, access) {
  if (access && !access.allowed) return access.reason;
  const pre = tpl.prerequisite;
  if (!pre) return null;
  const ok = (viewer?.rank ?? 0) >= (pre.minRank ?? 99) || (viewer?.renown ?? 0) >= (pre.minRenown ?? 999) || trust >= (pre.minTrust ?? 999);
  return ok ? null : `Requires rank ${pre.minRank}, renown ${pre.minRenown}, or trust ${pre.minTrust}`;
}

function pickTemplateFor(category, placeId, day) {
  const general = t => !t.institution && !t.authority && !t.faithRequired && !t.professionRequired;
  const list = catalog.filter(t => t.category === category && general(t));
  const pool = list.length ? list : catalog.filter(general);
  return pool[Math.floor(hash(`loc-tpl:${placeId}:${category}:${day}`) * pool.length)];
}

// Read-only data-driven contract for any enterable location (zero world mutation).
export function locationEncounterView(w, viewerId, place, {kind, buildingId = kind, buildingName, people = [], occupants = [], hour = hourOf(w), residence} = {}) {
  const tpl = LOCATION_TEMPLATES[kind];
  if (!tpl) throw Error('Unknown location kind: ' + kind);
  const viewer = w.actors?.[viewerId];
  const hidden = hiddenHeirs(w, viewerId);
  const region = w.regions?.[place.region] ?? {};
  const name = buildingName ?? (kind.charAt(0).toUpperCase() + kind.slice(1));
  const duty = resolveLocationDuty(w, place, people, kind, {hour, occupants, hidden});
  const special = isSpecialWindow(kind, hour);
  const claimedMap = w.locationEncounters?.claimed ?? {};
  const keeperActor = duty.keeper ? w.actors?.[duty.keeper.id] : null;
  const access = keeperActor ? conversationAccess(w, viewerId, duty.keeper.id, {residence}) : null;
  const trust = keeperActor ? Math.round(socialTrust(keeperActor, viewerId)) : 50;

  const story = duty.keeper && duty.open
    ? buildMidnightStory(w, viewerId, place, {id: duty.keeper.id, name: duty.keeper.name}, {hidden})
    : locationDiscoveryStory(w, viewerId, place, kind, name);

  const encounters = [];
  if (duty.open && tpl.offerKind) {
    const encId = `loc:${place.id}:${buildingId}:${w.day}:${tpl.offerKind}`;
    const claimed = !!claimedMap[`${viewerId}:${encId}`];
    const req = prerequisiteReason(tpl, viewer, trust, access);
    const goldReq = !req && (viewer?.gold ?? 0) < (tpl.costGold ?? 0) ? `Requires ${tpl.costGold} gold` : null;
    const finalReq = req ?? goldReq;

    if (tpl.offerKind === 'discovery') {
      encounters.push({
        id: encId, kind: 'discovery',
        label: kind === 'library' ? `Search rare folios (${tpl.costGold}g)` : `Explore & search ${name} (solo discovery)`,
        patronId: duty.keeper?.id ?? null, patronName: duty.keeper?.name ?? null,
        cost: {gold: tpl.costGold ?? 0}, prerequisite: finalReq, claimed, available: !finalReq && !claimed,
        outcomeSummary: kind === 'abandoned' || kind === 'wilderness'
          ? '+3 experience, +1 renown, +3 foraged supplies (once per site/day).'
          : '+3 experience, +1 renown from archival discovery (once per day).',
      });
    } else if (tpl.offerKind === 'trade') {
      encounters.push({
        id: encId, kind: 'trade',
        label: `Commission supplies with ${duty.keeper.name} (${tpl.costGold}g \u2192 +${tpl.tradeQty} provisions)`,
        patronId: duty.keeper.id, patronName: duty.keeper.name,
        cost: {gold: tpl.costGold}, prerequisite: finalReq, claimed, available: !finalReq && !claimed,
        outcomeSummary: `Transfers ${tpl.costGold}g into ${region.name ?? 'regional'} treasury for +${tpl.tradeQty} food supplies.`,
      });
    } else if (tpl.offerKind === 'recruit') {
      encounters.push({
        id: encId, kind: 'recruit',
        label: `Hire watch retainers from ${duty.keeper.name} (+${tpl.recruitTroops} troops, ${tpl.costGold}g)`,
        patronId: duty.keeper.id, patronName: duty.keeper.name,
        cost: {gold: tpl.costGold}, prerequisite: finalReq, claimed, available: !finalReq && !claimed,
        outcomeSummary: `+${tpl.recruitTroops} troops, +3 trust, gold conserved to ${duty.keeper.name}.`,
      });
    } else if (tpl.offerKind === 'mission' || tpl.offerKind === 'intrigue') {
      const mTpl = pickTemplateFor(tpl.missionCategory, `${place.id}:${buildingId}`, w.day);
      encounters.push({
        id: encId, kind: tpl.offerKind, category: tpl.missionCategory, templateId: mTpl.id,
        label: `${tpl.offerKind === 'intrigue' ? 'Unlock intrigue' : 'Take commission'}: ${mTpl.title} (${tpl.costGold}g)`,
        patronId: duty.keeper.id, patronName: duty.keeper.name,
        cost: {gold: tpl.costGold}, prerequisite: finalReq, claimed, available: !finalReq && !claimed,
        outcomeSummary: `Issues real "${mTpl.title}" (${tpl.missionCategory}) mission on mission board.`,
      });
    } else if (tpl.offerKind === 'story' && duty.keeper) {
      encounters.push({
        id: encId, kind: 'story',
        label: `Share a cup & hear local word with ${duty.keeper.name} (${tpl.costGold}g)`,
        patronId: duty.keeper.id, patronName: duty.keeper.name,
        cost: {gold: tpl.costGold}, prerequisite: finalReq, claimed, available: !finalReq && !claimed,
        outcomeSummary: '+3 trust, +2 experience, attributed chronicle/rumor (once per day).',
      });
    }
  }

  return {
    v: LOCATION_ENCOUNTER_VERSION,
    location: {id: buildingId, kind, name, placeId: place.id, regionId: place.region, kingdom: kingdomKey(region)},
    schedule: {hour, open: duty.open, status: duty.status, hoursLabel: duty.hoursLabel, closedReason: duty.closedReason, specialWindowActive: special, specialWindowLabel: tpl.specialWindow?.label ?? null},
    duty: {staffed: duty.staffed, mayBeEmpty: duty.mayBeEmpty, keeper: duty.keeper},
    story,
    encounters,
  };
}

// Authoritative execution for any location encounter (POST /location-encounter).
export function executeLocationEncounter(w, actorId, body = {}, {contract, residence} = {}) {
  const a = w.actors?.[actorId];
  if (!a?.alive || (a.age ?? 0) < 18) throw Error('Living adult traveler required');
  if (!contract) throw Error('Location encounter unavailable');
  if (!contract.schedule.open) throw Error(contract.schedule.closedReason ?? 'This venue is closed at this hour.');

  const encId = String(body.encounterId ?? contract.encounters?.[0]?.id ?? '');
  const enc = (contract.encounters ?? []).find(e => e.id === encId);
  if (!enc) throw Error('No such encounter is available here right now.');

  const ledger = (w.locationEncounters ??= {claimed: {}, daily: {}});
  const claimKey = `${actorId}:${enc.id}`;
  const dayKindKey = `${actorId}:${w.day}:${contract.location.kind}`;
  if (ledger.claimed[claimKey]) throw Error('You have already completed this location encounter.');
  if (ledger.daily[dayKindKey]) throw Error(`You have already taken a ${contract.location.kind} opportunity today.`);
  if (enc.prerequisite) throw Error(enc.prerequisite);

  const cost = enc.cost?.gold ?? 0;
  if (cost > 0 && (a.gold ?? 0) < cost) throw Error(`Not enough gold: ${cost} needed.`);

  const hidden = hiddenHeirs(w, actorId);
  const patron = enc.patronId ? w.actors?.[enc.patronId] : null;
  if (enc.patronId) {
    if (!patron?.alive || hidden.has(enc.patronId) || (patron.age ?? 0) < 18) throw Error('Contact unavailable');
    const acc = conversationAccess(w, actorId, enc.patronId, {residence});
    if (!acc.allowed) throw Error(acc.reason);
  }

  const regionId = contract.location.regionId;

  if (enc.kind === 'discovery') {
    if (cost > 0) transferGold(w, 'actor:' + actorId, 'region:' + regionId, cost, contract.location.kind + ' discovery fee');
    a.experience = (a.experience ?? 0) + 3;
    a.renown = (a.renown ?? 0) + 1;
    const foraged = ['abandoned', 'wilderness'].includes(contract.location.kind) ? 3 : 0;
    if (foraged > 0) a.food = (a.food ?? 0) + foraged;
    ledger.claimed[claimKey] = {day: w.day, kind: 'discovery', locationId: contract.location.id};
    ledger.daily[dayKindKey] = enc.id;
    a.travelJournal ??= []; a.travelJournal.push({day: w.day, place: contract.location.placeId, kind: 'location-discovery', location: contract.location.kind});
    a.travelJournal = a.travelJournal.slice(-100);
    return {ok: true, kind: 'discovery', encounterId: enc.id, story: contract.story, reward: {experience: 3, renown: 1, food: foraged}};
  }

  if (enc.kind === 'story') {
    if (cost > 0) transferGold(w, 'actor:' + actorId, 'region:' + regionId, cost, contract.location.kind + ' story');
    rememberMeeting(w, actorId, patron.id, contract.location.kind + ' story');
    a.trust ??= {}; a.trust[patron.id] = clamp((a.trust[patron.id] ?? 50) + 3, -100, 100);
    patron.trust ??= {}; patron.trust[actorId] = clamp((patron.trust[actorId] ?? 50) + 3, -100, 100);
    a.experience = (a.experience ?? 0) + 2;
    ledger.claimed[claimKey] = {day: w.day, kind: 'story', patronId: patron.id};
    ledger.daily[dayKindKey] = enc.id;
    return {ok: true, kind: 'story', encounterId: enc.id, story: contract.story, reward: {trust: 3, experience: 2}};
  }

  if (enc.kind === 'trade') {
    const qty = LOCATION_TEMPLATES[contract.location.kind]?.tradeQty ?? 8;
    transferGold(w, 'actor:' + actorId, 'region:' + regionId, cost, contract.location.kind + ' supply commission');
    a.food = (a.food ?? 0) + qty;
    rememberMeeting(w, actorId, patron.id, contract.location.kind + ' trade');
    ledger.claimed[claimKey] = {day: w.day, kind: 'trade', patronId: patron.id};
    ledger.daily[dayKindKey] = enc.id;
    return {ok: true, kind: 'trade', encounterId: enc.id, costGold: cost, foodAdded: qty};
  }

  if (enc.kind === 'recruit') {
    const troops = LOCATION_TEMPLATES[contract.location.kind]?.recruitTroops ?? 2;
    transferGold(w, 'actor:' + actorId, 'actor:' + patron.id, cost, contract.location.kind + ' recruitment');
    a.soldiers = (a.soldiers ?? 0) + troops;
    a.army ??= {}; a.army.levy = (a.army.levy ?? 0) + troops;
    rememberMeeting(w, actorId, patron.id, contract.location.kind + ' recruitment');
    patron.trust ??= {}; patron.trust[actorId] = clamp((patron.trust[actorId] ?? 50) + 3, -100, 100);
    ledger.claimed[claimKey] = {day: w.day, kind: 'recruit', patronId: patron.id};
    ledger.daily[dayKindKey] = enc.id;
    return {ok: true, kind: 'recruit', encounterId: enc.id, costGold: cost, troopsAdded: troops};
  }

  if (enc.kind === 'mission' || enc.kind === 'intrigue') {
    const tpl = catalog.find(t => t.id === enc.templateId);
    if (!tpl) throw Error('Mission template unavailable');
    const need = Math.max(0, tpl.reward.gold - (patron.gold ?? 0));
    if (need > 0) {
      const reg = w.regions[regionId];
      if ((reg?.treasury ?? 0) < need) throw Error('Regional coffers cannot underwrite this commission today.');
      transferGold(w, 'region:' + regionId, 'actor:' + patron.id, need, contract.location.kind + ' mission escrow');
    }
    if (cost > 0) transferGold(w, 'actor:' + actorId, 'region:' + regionId, cost, contract.location.kind + ' briefing fee');
    const missionId = `loc-${contract.location.placeId}-${contract.location.kind}-${w.day}-${patron.id}`;
    const mission = issue(w, {
      id: missionId, templateId: tpl.id, regionId, issuerId: patron.id,
      obligation: 'optional', minimumRank: 0, expiresIn: 5, targetId: actorId,
    });
    rememberMeeting(w, actorId, patron.id, contract.location.kind + ' mission');
    ledger.claimed[claimKey] = {day: w.day, kind: enc.kind, missionId, patronId: patron.id};
    ledger.daily[dayKindKey] = enc.id;
    a.travelJournal ??= []; a.travelJournal.push({day: w.day, place: contract.location.placeId, kind: 'location-mission', missionId});
    a.travelJournal = a.travelJournal.slice(-100);
    return {ok: true, kind: enc.kind, encounterId: enc.id, missionId: mission.id, title: mission.title, category: mission.category, costGold: cost};
  }

  throw Error('Unsupported encounter kind');
}
