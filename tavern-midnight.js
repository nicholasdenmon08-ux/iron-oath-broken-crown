// TAVERN-MIDNIGHT-73: Late-night tavern patrons, midnight stories, and actionable offers.
// Extends TAVERN-KEEPER-72 within the 21:00–22:59 late-night operating window (while an authoritative
// innkeeper or duty substitute is on duty). Stories draw strictly from real non-concealed, non-minor
// world chronicles or clearly attributed kingdom rumors. Actionable offers reuse engine.js missions,
// transferGold conservation, and rememberMeeting/socialTrust with strict per-offer & daily anti-farming.
import {createHash} from 'node:crypto';
import {LATE_NIGHT_HOURS, isLateNightTavern, isTavernOpen, hourOf} from './npc-schedule.js';
import {hiddenHeirs} from './heir-privacy.js';
import {displayName} from './npc-identity.js';
import {conversationAccess} from './conversation-access.js';
import {rememberMeeting, socialTrust} from './social-memory.js';
import {transferGold} from './integration.js';
import {issue} from './engine.js';
import {catalog} from './catalog.js';
import {narrativeStoriesFor} from './living-narrative.js';

export const TAVERN_MIDNIGHT_VERSION = 1;
export const STORY_DRINK_COST = 2;
export const MERCENARY_HIRE_COST = 15;
export const MERCENARY_HIRE_TROOPS = 2;

const hash = s => createHash('sha1').update(String(s)).digest().readUInt32BE(0) / 2 ** 32;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

export const KINGDOM_MOTIFS = Object.freeze({
  westmark: {
    rumors: [
      'A coasting skipper swears lights moved along the headland cliffs past dusk.',
      'Dockhands at Westmark harbour mutter about salt-cargo wagons missing on the Delmont road.',
      'Old mariners speak of a sunken watch-beacon stone visible only at low tide.',
    ],
    explorationTemplate: 'exploration-3',
    intrigueTemplate: 'espionage-7',
  },
  ashford: {
    rumors: [
      'Teamsters on the king\u2019s road say toll-stones were shifted by night near the shire boundary.',
      'Millers whisper that grain tallies from the outer estates arrived light before the market bell.',
      'A travelling harper tells of an old royal boundary oak struck clean through in last month\u2019s gale.',
    ],
    explorationTemplate: 'exploration-1',
    intrigueTemplate: 'espionage-3',
  },
  northreach: {
    rumors: [
      'Trappers down from the high pines report wolf packs following the timber sledges after sundown.',
      'Watchmen on the frost pass claim distant cairn fires flickered across the ridge.',
      'A sled-driver swears an ice-locked quarry trail thawed enough to show old ironwork.',
    ],
    explorationTemplate: 'exploration-6',
    intrigueTemplate: 'espionage-1',
  },
  valewood: {
    rumors: [
      'Woodcutters speak of overgrown waystones uncovered along the deep greenwood track.',
      'Foresters say strange lantern smoke rose from the hollow beyond the old bridge.',
      'An herb-gatherer claims deer herds shifted east after riders passed at twilight.',
    ],
    explorationTemplate: 'exploration-2',
    intrigueTemplate: 'espionage-6',
  },
  dunmere: {
    rumors: [
      'Bargemen swear a pole-boat slipped past the fen lock without paying river dues.',
      'Reed-cutters talk of an old causeway emerging out of the misted marsh.',
      'Lock-keepers whisper that sealed letters travelled downriver under a wool manifest.',
    ],
    explorationTemplate: 'exploration-5',
    intrigueTemplate: 'espionage-5',
  },
  yamamah: {
    rumors: [
      'Caravan scouts report dry-well markers rearranged along the eastern dune track.',
      'Spice factors murmur about unescorted pack trains skirting the oasis watch-posts.',
      'Night-watch riders tell of old cistern stones exposed where the wind scoured the ridge.',
    ],
    explorationTemplate: 'exploration-4',
    intrigueTemplate: 'espionage-2',
  },
});

function kingdomKey(region) {
  const k = String(region?.culture ?? region?.name ?? region?.id ?? '').toLowerCase();
  for (const name of Object.keys(KINGDOM_MOTIFS)) if (k.includes(name)) return name;
  return 'westmark';
}

// Privacy-checked chronicle lookup: NEVER leaks concealed heirs or minors.
function publicChronicleStory(w, viewerId, place, patron, hidden) {
  const safeActor = id => {
    const a = w.actors?.[id];
    if (!a || hidden.has(id) || (a.age ?? 0) < 18 || a.provisionalAge) return null;
    return displayName(w, a);
  };
  // 1. Active siege or war in this region (public world fact)
  if (w.sieges?.[place.region]) {
    return {
      attribution: 'chronicle',
      sourceLabel: `World Chronicle (Day ${w.day})`,
      title: `Siege tidings in ${w.regions[place.region]?.name ?? 'the realm'}`,
      text: `${patron.name} recalls the siege gripping ${w.regions[place.region]?.name ?? 'these lands'} on Day ${w.day}, and how supply lines strain after dark.`,
    };
  }
  const activeWar = Object.entries(w.treaties ?? {}).find(([k, v]) => v === 'war' && k.split(':').includes(place.region));
  if (activeWar) {
    const otherId = activeWar[0].split(':').find(r => r !== place.region);
    const otherName = w.regions?.[otherId]?.name ?? 'a rival realm';
    return {
      attribution: 'chronicle',
      sourceLabel: `World Chronicle (Day ${w.day})`,
      title: `War drums toward ${otherName}`,
      text: `${patron.name} speaks quietly of the declared war between ${w.regions[place.region]?.name ?? 'this realm'} and ${otherName}, recounting the muster orders riders brought through the gate.`,
    };
  }
  // 2. Real adult non-concealed events from w.chronicles.events
  const events = [...(w.chronicles?.events ?? [])].reverse();
  for (const ev of events) {
    if (!['death', 'marriage'].includes(ev.type)) continue;
    const who = safeActor(ev.actor);
    if (!who) continue;
    if (w.actors[ev.actor]?.regionId !== place.region) continue;
    if (ev.type === 'marriage') {
      const spId = (ev.related ?? []).find(r => r !== ev.actor);
      const sp = safeActor(spId);
      if (!sp) continue;
      return {
        attribution: 'chronicle',
        sourceLabel: `World Chronicle (Day ${ev.day})`,
        title: `The union of ${who} and ${sp}`,
        text: `${patron.name} raises a cup to the recorded marriage of ${who} and ${sp} on Day ${ev.day} in ${w.regions[place.region]?.name ?? 'the realm'}.`,
      };
    }
    return {
      attribution: 'chronicle',
      sourceLabel: `World Chronicle (Day ${ev.day})`,
      title: `In memory of ${who}`,
      text: `${patron.name} tells a quiet midnight tale of ${who}, whose passing on Day ${ev.day} is still remembered in ${place.name}.`,
    };
  }
  // 3. Real completed mission in this region from w.journal (public adult actor only)
  const jEntries = [...(w.journal ?? [])].reverse();
  for (const j of jEntries) {
    if (!['success', 'failure', 'partial'].includes(j.event) || !j.mission) continue;
    const m = w.missions?.[j.mission];
    if (!m || m.regionId !== place.region) continue;
    const who = safeActor(j.actor);
    if (!who) continue;
    return {
      attribution: 'chronicle',
      sourceLabel: `World Chronicle (Day ${j.day})`,
      title: m.title,
      text: `${patron.name} recounts how ${who} answered "${m.title}" on Day ${j.day} (${j.event}), a deed still debated by the hearth.`,
    };
  }
  return null;
}

export function buildMidnightStory(w, viewerId, place, patron, {hidden = hiddenHeirs(w, viewerId)} = {}) {
  const fromNarrative = narrativeStoriesFor(w, viewerId, place.region, {patronName: patron.name, limit: 1})[0];
  if (fromNarrative) return fromNarrative;
  const fromChronicle = publicChronicleStory(w, viewerId, place, patron, hidden);
  if (fromChronicle) return fromChronicle;
  const region = w.regions?.[place.region] ?? {};
  const motif = KINGDOM_MOTIFS[kingdomKey(region)];
  const idx = Math.floor(hash(`rumor:${place.id}:${w.day}:${patron.id}`) * motif.rumors.length);
  const a = w.actors?.[viewerId], b = w.actors?.[patron.id];
  const trust = a && b ? Math.round(socialTrust(b, viewerId)) : 50;
  const tone = (a?.renown ?? 0) >= 20 || trust >= 60
    ? `${patron.name} leans in with respect for your name: `
    : `${patron.name} lowers their voice as an unconfirmed tale: `;
  return {
    attribution: 'rumor',
    sourceLabel: `Attributed Rumor (${patron.name}, ${region.name ?? place.name})`,
    title: `Midnight word in ${place.name}`,
    text: tone + motif.rumors[idx],
  };
}

function offerIdFor(placeId, day, patronId, kind) {
  return `mn:${placeId}:${day}:${patronId}:${kind}`;
}

function buildOffer(w, viewerId, place, patron, access, claimedMap) {
  const viewer = w.actors[viewerId], region = w.regions?.[place.region] ?? {};
  const motif = KINGDOM_MOTIFS[kingdomKey(region)];
  const trust = Math.round(socialTrust(w.actors[patron.id], viewerId));
  const renown = viewer?.renown ?? 0, rank = viewer?.rank ?? 0;

  if (patron.archetype === 'storyteller') {
    const id = offerIdFor(place.id, w.day, patron.id, 'story');
    return {
      id, kind: 'story', label: `Buy a round & hear midnight story (${STORY_DRINK_COST}g)`,
      cost: {gold: STORY_DRINK_COST},
      claimed: !!claimedMap[`${viewerId}:${id}`],
      available: access.allowed && !claimedMap[`${viewerId}:${id}`],
      prerequisite: access.allowed ? null : access.reason,
      outcomeSummary: 'Attributed world chronicle or rumor, +3 trust, +2 experience (once per story).',
    };
  }
  if (patron.archetype === 'mercenary') {
    const id = offerIdFor(place.id, w.day, patron.id, 'recruit');
    const enoughGold = (viewer?.gold ?? 0) >= MERCENARY_HIRE_COST;
    const req = !access.allowed ? access.reason : (!enoughGold ? `Requires ${MERCENARY_HIRE_COST} gold` : null);
    return {
      id, kind: 'recruit', label: `Hire late-night blades (+${MERCENARY_HIRE_TROOPS} troops, ${MERCENARY_HIRE_COST}g)`,
      cost: {gold: MERCENARY_HIRE_COST},
      claimed: !!claimedMap[`${viewerId}:${id}`],
      available: !req && !claimedMap[`${viewerId}:${id}`],
      prerequisite: req,
      outcomeSummary: `+${MERCENARY_HIRE_TROOPS} mercenary troops, +4 trust, persisted in army & journal.`,
    };
  }
  if (patron.archetype === 'traveler') {
    const id = offerIdFor(place.id, w.day, patron.id, 'mission-exploration');
    const tpl = catalog.find(t => t.id === motif.explorationTemplate) ?? catalog.find(t => t.category === 'exploration');
    const fee = 5;
    const req = !access.allowed ? access.reason : ((viewer?.gold ?? 0) < fee ? `Requires ${fee} gold for maps & briefing` : null);
    return {
      id, kind: 'accept-mission', category: 'exploration', templateId: tpl.id,
      label: `Take exploration lead: ${tpl.title} (${fee}g briefing)`,
      cost: {gold: fee},
      claimed: !!claimedMap[`${viewerId}:${id}`],
      available: !req && !claimedMap[`${viewerId}:${id}`],
      prerequisite: req,
      outcomeSummary: `Unlocks real mission "${tpl.title}" in ${region.name ?? place.name} via mission board.`,
    };
  }
  // Discreet contact -> intrigue / espionage gated by reputation, rank, or trust
  const id = offerIdFor(place.id, w.day, patron.id, 'mission-intrigue');
  const tpl = catalog.find(t => t.id === motif.intrigueTemplate) ?? catalog.find(t => t.category === 'espionage');
  const fee = 8;
  const trusted = rank >= 2 || renown >= 10 || trust >= 55;
  const req = !access.allowed ? access.reason : (!trusted ? 'Requires rank 2, renown 10, or trust 55' : ((viewer?.gold ?? 0) < fee ? `Requires ${fee} gold for informants` : null));
  return {
    id, kind: 'accept-mission', category: 'espionage', templateId: tpl.id,
    label: `Unlock intrigue lead: ${tpl.title} (${fee}g)`,
    cost: {gold: fee},
    claimed: !!claimedMap[`${viewerId}:${id}`],
    available: !req && !claimedMap[`${viewerId}:${id}`],
    prerequisite: req,
    outcomeSummary: `Unlocks real espionage mission "${tpl.title}" with persistent consequences.`,
  };
}

// Strictly read-only late-night view attached to settlementView().tavern.lateNight (never mutates w).
export function lateNightView(w, viewerId, place, tavern, {hour = hourOf(w), residence} = {}) {
  if (!tavern) return null;
  const active = !!tavern.open && isLateNightTavern(hour);
  const windowLabel = '21:00\u201323:00';
  if (!active) {
    return {active: false, windowLabel, quiet: true, patrons: []};
  }
  const hidden = hiddenHeirs(w, viewerId);
  const claimedMap = w.tavernMidnight?.claimed ?? {};
  const patrons = [];
  for (const p of tavern.lateNightPatrons ?? []) {
    const a = w.actors?.[p.id];
    if (!a || !a.alive || hidden.has(p.id) || (a.age ?? 0) < 18 || a.provisionalAge) continue;
    const access = conversationAccess(w, viewerId, p.id, {residence});
    const story = buildMidnightStory(w, viewerId, place, p, {hidden});
    const offer = buildOffer(w, viewerId, place, p, access, claimedMap);
    patrons.push({
      id: p.id, name: p.name, archetype: p.archetype, role: p.role, activity: p.activity,
      trust: Math.round(socialTrust(a, viewerId)),
      talkAllowed: access.allowed, talkReason: access.reason,
      story, offer,
    });
  }
  return {active: true, windowLabel, quiet: patrons.length === 0, patrons};
}

// Authoritative state-mutating action for late-night patrons (POST /tavern-midnight).
export function executeTavernMidnight(w, actorId, body = {}, {view, residence, hour} = {}) {
  const a = w.actors?.[actorId];
  if (!a?.alive || (a.age ?? 0) < 18) throw Error('Living adult traveler required');
  if (!view?.viewer?.present) throw Error('You must be present at the settlement tavern');
  const h = hour ?? view.life?.hour ?? hourOf(w);
  if (!view.tavern?.open || !isTavernOpen(h)) throw Error((view.tavern?.name ?? 'The tavern') + ' is closed (open 06:00\u201323:00).');
  if (!isLateNightTavern(h)) throw Error('Late-night patrons gather between 21:00 and 23:00.');

  const ln = view.tavern.lateNight;
  const patronId = String(body.patronId ?? body.other ?? '');
  const entry = (ln?.patrons ?? []).find(p => p.id === patronId);
  if (!entry) throw Error('That patron is not in the tavern tonight.');

  const hidden = hiddenHeirs(w, actorId);
  const b = w.actors[patronId];
  if (!b?.alive || hidden.has(patronId) || (b.age ?? 0) < 18) throw Error('Conversation unavailable');
  const access = conversationAccess(w, actorId, patronId, {residence});
  if (!access.allowed) throw Error(access.reason);

  const action = String(body.action ?? entry.offer.kind);
  const ledger = (w.tavernMidnight ??= {claimed: {}, daily: {}});
  const dayKey = `${actorId}:${w.day}:${action === 'story' ? 'story' : 'contract'}`;
  const offerId = action === 'story' ? offerIdFor(view.place.id, w.day, patronId, 'story') : entry.offer.id;
  const claimKey = `${actorId}:${offerId}`;
  if (ledger.claimed[claimKey]) throw Error('You have already settled this late-night offer.');
  if (ledger.daily[dayKey]) throw Error(action === 'story' ? 'You have already heard a midnight story reward tonight.' : 'You have already taken a late-night contract tonight.');

  const regionId = view.region?.id ?? w.geography?.places?.[view.place?.id]?.region;

  if (action === 'story') {
    if ((a.gold ?? 0) < STORY_DRINK_COST) throw Error(`Not enough gold: ${STORY_DRINK_COST} needed for a round.`);
    transferGold(w, 'actor:' + actorId, 'region:' + regionId, STORY_DRINK_COST, 'midnight story round');
    rememberMeeting(w, actorId, patronId, 'midnight story');
    a.trust ??= {}; a.trust[patronId] = clamp((a.trust[patronId] ?? 50) + 3, -100, 100);
    b.trust ??= {}; b.trust[actorId] = clamp((b.trust[actorId] ?? 50) + 3, -100, 100);
    a.experience = (a.experience ?? 0) + 2;
    ledger.claimed[claimKey] = {day: w.day, action: 'story', patronId, placeId: view.place.id};
    ledger.daily[dayKey] = offerId;
    a.travelJournal ??= []; a.travelJournal.push({day: w.day, place: view.tavern.id, kind: 'midnight-story', other: patronId});
    a.travelJournal = a.travelJournal.slice(-100);
    return {ok: true, action: 'story', offerId, patron: {id: patronId, name: entry.name, role: entry.role}, story: entry.story, costGold: STORY_DRINK_COST, reward: {trust: 3, experience: 2}};
  }

  if (action === 'recruit') {
    if (entry.archetype !== 'mercenary') throw Error('This patron does not offer mercenary recruitment.');
    if ((a.gold ?? 0) < MERCENARY_HIRE_COST) throw Error(`Not enough gold: ${MERCENARY_HIRE_COST} needed.`);
    transferGold(w, 'actor:' + actorId, 'actor:' + patronId, MERCENARY_HIRE_COST, 'late-night mercenary hire');
    a.soldiers = (a.soldiers ?? 0) + MERCENARY_HIRE_TROOPS;
    a.army ??= {}; a.army.mercenary = (a.army.mercenary ?? 0) + MERCENARY_HIRE_TROOPS;
    rememberMeeting(w, actorId, patronId, 'mercenary hire');
    b.trust ??= {}; b.trust[actorId] = clamp((b.trust[actorId] ?? 50) + 4, -100, 100);
    ledger.claimed[claimKey] = {day: w.day, action: 'recruit', patronId, placeId: view.place.id};
    ledger.daily[dayKey] = offerId;
    a.travelJournal ??= []; a.travelJournal.push({day: w.day, place: view.tavern.id, kind: 'midnight-recruit', other: patronId, troops: MERCENARY_HIRE_TROOPS});
    a.travelJournal = a.travelJournal.slice(-100);
    return {ok: true, action: 'recruit', offerId, patron: {id: patronId, name: entry.name, role: entry.role}, costGold: MERCENARY_HIRE_COST, troopsAdded: MERCENARY_HIRE_TROOPS};
  }

  if (action === 'accept-mission') {
    if (entry.offer.kind !== 'accept-mission') throw Error('This patron is not offering a mission lead.');
    if (entry.offer.prerequisite) throw Error(entry.offer.prerequisite);
    const fee = entry.offer.cost?.gold ?? 0;
    if ((a.gold ?? 0) < fee) throw Error(`Not enough gold: ${fee} needed.`);
    const tpl = catalog.find(t => t.id === entry.offer.templateId);
    if (!tpl) throw Error('Mission template unavailable');
    // Fund mission escrow strictly with conservation (from region treasury if patron lacks reward gold; never print money).
    const need = Math.max(0, tpl.reward.gold - (b.gold ?? 0));
    if (need > 0) {
      const reg = w.regions[regionId];
      if ((reg?.treasury ?? 0) < need) throw Error('Local coffers cannot underwrite this contract tonight.');
      transferGold(w, 'region:' + regionId, 'actor:' + patronId, need, 'midnight contract escrow');
    }
    if (fee > 0) transferGold(w, 'actor:' + actorId, 'region:' + regionId, fee, 'midnight briefing fee');
    const missionId = `mn-${view.place.id}-${w.day}-${patronId}`;
    const mission = issue(w, {
      id: missionId,
      templateId: tpl.id,
      regionId,
      issuerId: patronId,
      obligation: 'optional',
      minimumRank: 0,
      expiresIn: 5,
      targetId: actorId,
    });
    rememberMeeting(w, actorId, patronId, 'midnight mission lead');
    ledger.claimed[claimKey] = {day: w.day, action: 'accept-mission', patronId, missionId, placeId: view.place.id};
    ledger.daily[dayKey] = offerId;
    a.travelJournal ??= []; a.travelJournal.push({day: w.day, place: view.tavern.id, kind: 'midnight-mission', other: patronId, missionId});
    a.travelJournal = a.travelJournal.slice(-100);
    return {ok: true, action: 'accept-mission', offerId, missionId: mission.id, title: mission.title, category: mission.category, costGold: fee, patron: {id: patronId, name: entry.name, role: entry.role}};
  }

  throw Error('Unknown late-night tavern action');
}
