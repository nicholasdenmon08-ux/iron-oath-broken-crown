// Cinematic artwork: shared schema, validation and stable assignment rules (no Node or DOM dependencies, so the
// server and the browser use the same code). Cinematic art (portraits, settlement illustrations, dialogue
// backgrounds, seasonal landscapes, historical illustrations) is independent of the interactive sprite/tile
// manifest in asset-manifest.js: it never changes footprints, hit areas or gameplay.
//
// Assignment rules
// - Explicit assignments (manifest.assignments) always win and are stable: they persist across syncs, and a
//   later delivery can never silently move them.
// - Named characters get a portrait ONLY by explicit assignment (actor id -> entry). One portrait entry may be
//   assigned to at most one actor, so an identical portrait is never recycled across named characters.
//   Without an assignment the game keeps its unique procedural portrait.
// - Everything else falls back deterministically by rendezvous hashing on a stable key (place id, venue key,
//   region+season, chronicle event): the same key always gets the same picture, and adding new art only moves
//   the keys the new art wins.
// - Art approved with a recorded scope (approval.scope, e.g. "approved concept · stone pass pending") is reachable
//   ONLY through an explicit assignment, never through a fallback pick, and its scope note travels with it so the
//   UI shows it beside the picture. Arrival panels (assignments.arrivals: place id -> settlement art) are one such
//   explicit binding: shown when the player is in the town itself, with the place's own illustration as fallback.
// - Portraits are looked up by actor id only through a visibility predicate; without one the lookup fails closed.

export const CATEGORIES = ['portrait', 'settlement', 'dialogue-background', 'landscape', 'historical'];
export const KINGDOMS = ['Yamamah', 'Ashford', 'Northreach', 'Valewood', 'Dunmere', 'Westmark'];
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
export const TERRAINS = ['plains', 'mountains', 'river', 'forest', 'coast', 'farmland'];
export const PLACE_TYPES = ['kingdom', 'province', 'county', 'fiefdom', 'village', 'site', 'fortress', 'city', 'religious'];
export const VENUES = ['tavern', 'great-hall', 'throne-room', 'chapel', 'market', 'camp', 'road', 'harbour', 'library', 'scriptorium', 'forge', 'manor', 'cottage', 'council', 'dungeon', 'field', 'garden', 'ship'];
export const EVENT_TYPES = ['birth', 'death', 'coming-of-age', 'marriage', 'battle', 'siege', 'coronation', 'succession', 'founding', 'treaty', 'rebellion', 'plague', 'famine', 'pilgrimage', 'manuscript', 'discovery', 'chronicle'];
export const METHODS = ['human', 'ai-generated', 'cc0-pack', 'procedural'];
export const FORMATS = ['png', 'jpeg', 'webp'];
// Nicholas delegated artwork approval to Rowan and Merlin (PR #3); he may still approve but is never required.
export const AUTHORIZED_REVIEWERS = ['Nicholas', 'Rowan', 'Merlin'];
export const STATUSES = ['approved', 'rejected', 'revoked'];
export const ASSIGNMENT_KINDS = {actors: 'portrait', places: 'settlement', venues: 'dialogue-background', landscapes: 'landscape', events: 'historical', arrivals: 'settlement'};
export const SCHEMA = 'iron-oath-cinematic/1';

const SHA = /^[0-9a-f]{64}$/;
const ID = /^cine:(portrait|settlement|dialogue-background|landscape|historical):[0-9a-f]{16}$/;
const DERIVED = /^derived\/[0-9a-f]{64}-\d{2,4}\.(jpg|png|webp)$/;
const ORIGINAL = /^originals\/[0-9a-f]{64}\.(png|jpg|webp)$/;
const DATE = /^\d{4}-\d{2}-\d{2}/;
const KEYPART = /^[A-Za-z0-9_.:-]{1,120}$/;

export const entryId = (category, sha256) => `cine:${category}:${sha256.slice(0, 16)}`;
export const emptyManifest = () => ({schema: SCHEMA, entries: [], assignments: {actors: {}, places: {}, venues: {}, landscapes: {}, events: {}, arrivals: {}}});
export const restricted = e => !!(e?.subject?.minor || e?.subject?.concealed);

// Tags each category may carry, with their allowed values (null = free stable key).
const TAGS = {
  portrait: {kingdom: KINGDOMS, pool: [true, false], sex: ['female', 'male'], age: ['child', 'youth', 'adult', 'elder']},
  settlement: {kingdom: KINGDOMS, placeType: PLACE_TYPES, terrain: TERRAINS, season: SEASONS},
  'dialogue-background': {kingdom: KINGDOMS, venue: VENUES, season: SEASONS, time: ['day', 'night']},
  landscape: {kingdom: KINGDOMS, terrain: TERRAINS, season: SEASONS},
  historical: {kingdom: KINGDOMS, eventType: EVENT_TYPES}
};
const REQUIRED_TAGS = {'dialogue-background': ['venue'], historical: ['eventType']};

export function tagProblems(category, tags = {}) {
  const allowed = TAGS[category], out = [];
  if (!allowed) return ['unknown category'];
  if (tags == null || typeof tags !== 'object' || Array.isArray(tags)) return ['tags must be an object'];
  for (const [k, v] of Object.entries(tags)) {
    if (!(k in allowed)) out.push(`tag ${k} is not used by ${category} art`);
    else if (!allowed[k].includes(v)) out.push(`tag ${k} must be one of ${allowed[k].join(', ')}`);
  }
  for (const k of REQUIRED_TAGS[category] ?? []) if (tags[k] == null) out.push(`${category} art needs tag ${k}`);
  return out;
}

export function provenanceProblems(p) {
  const out = [];
  if (!p || typeof p !== 'object') return ['missing provenance'];
  if (!METHODS.includes(p.method)) out.push(`provenance.method must be one of ${METHODS.join(', ')}`);
  if (!(nonEmpty(p.author) || nonEmpty(p.source))) out.push('provenance needs an author or source');
  if (p.method === 'ai-generated' && !(nonEmpty(p.generator) && nonEmpty(p.prompt))) out.push('AI-generated art must record its generator and prompt');
  return out;
}

export function licenceProblems(l) {
  if (!l || typeof l !== 'object' || !nonEmpty(l.name)) return ['missing licence name'];
  // Rights are never inferred: only an explicit, recorded `commercialUse: true` qualifies.
  if (l.commercialUse !== true) return ['commercial-use rights are not recorded (licence.commercialUse must be exactly true)'];
  return [];
}

export const approvalProblems = a => !a || !STATUSES.includes(a.status) ? ['approval.status must be approved, rejected or revoked']
  : !AUTHORIZED_REVIEWERS.includes(a.by) ? [`approval.by must be an authorized reviewer (${AUTHORIZED_REVIEWERS.join(', ')})`]
  : !DATE.test(a.date ?? '') ? ['approval needs a date']
  : a.scope != null && !(nonEmpty(a.scope) && a.scope.length <= 120) ? ['approval.scope must be a short note (1-120 characters)'] : [];
// Conditionally approved art (a recorded scope) is never picked by a fallback: only an explicit assignment shows it.
export const scoped = e => e?.approval?.scope != null;

const nonEmpty = s => typeof s === 'string' && s.trim().length > 0;

export function validateCinematicManifest(m) {
  const errors = [];
  if (!m || m.schema !== SCHEMA || !Array.isArray(m.entries)) return [`manifest must have schema ${SCHEMA} and an entries array`];
  const ids = new Map(), hashes = new Map(), files = new Set();
  for (const [i, e] of m.entries.entries()) {
    const at = `entry ${i} (${e?.id ?? 'no id'})`, bad = msg => errors.push(`${at}: ${msg}`);
    if (!CATEGORIES.includes(e?.category)) { bad(`category must be one of ${CATEGORIES.join(', ')}`); continue; }
    if (!SHA.test(e.sha256 ?? '')) { bad('needs the sha256 of its original'); continue; }
    if (e.id !== entryId(e.category, e.sha256) || !ID.test(e.id)) bad('id must be cine:<category>:<first 16 hex of sha256>');
    if (ids.has(e.id)) bad('duplicate id'); ids.set(e.id, e);
    if (hashes.has(e.sha256)) bad(`exact duplicate of ${hashes.get(e.sha256)}`); hashes.set(e.sha256, e.id);
    if (!FORMATS.includes(e.format)) bad('format must be png, jpeg or webp');
    if (!(e.dimensions?.width > 0 && e.dimensions?.height > 0)) bad('needs dimensions');
    for (const p of [...provenanceProblems(e.provenance), ...approvalProblems(e.approval), ...tagProblems(e.category, e.tags ?? {})]) bad(p);
    if (e.approval?.status === 'approved') for (const p of licenceProblems(e.licence)) bad(p);
    if (e.subject != null && (typeof e.subject !== 'object' || Object.keys(e.subject).some(k => !['minor', 'concealed', 'named'].includes(k)))) bad('subject may only record minor, concealed and named');
    if (e.category !== 'portrait' && e.subject?.named) bad('only portraits depict named characters');
    for (const d of e.derivatives ?? []) {
      if (!DERIVED.test(d?.file ?? '') || !d.file.startsWith(`derived/${e.sha256}-`)) bad('derivative file must be derived/<original sha256>-<width>.<ext>');
      else if (files.has(d.file)) bad('derivative listed twice'); else files.add(d.file);
      if (!SHA.test(d?.sha256 ?? '')) bad('derivative needs its sha256');
      if (!(d?.width > 0 && d?.height > 0)) bad('derivative needs width and height');
    }
    if (e.original != null && (!ORIGINAL.test(e.original.file ?? '') || !e.original.file.startsWith(`originals/${e.sha256}.`))) bad('original mirror must be originals/<sha256>.<ext>');
    if (e.approval?.status === 'approved' && !(e.derivatives?.length || e.original)) bad('approved art needs at least one servable file');
    if (e.placeholder != null && !/^#[0-9a-f]{6}$/.test(e.placeholder)) bad('placeholder must be #rrggbb');
    // optional focal point (0..1) for ArtFrame crops (art-frame.js): keeps the subject in view at any aspect
    if (e.focal != null && !(typeof e.focal === 'object' && [e.focal.x, e.focal.y].every(v => typeof v === 'number' && v >= 0 && v <= 1) && Object.keys(e.focal).every(k => k === 'x' || k === 'y'))) bad('focal must be {x, y} with both in 0..1');
  }
  // withdrawn assignments: a reviewer took this (kind, key, id) binding back; a later Merlin delivery must never restore it
  if (m.withdrawn != null) {
    if (!Array.isArray(m.withdrawn)) errors.push('withdrawn must be an array');
    else for (const [i, w] of m.withdrawn.entries()) {
      if (!Object.keys(ASSIGNMENT_KINDS).includes(w?.kind) || !KEYPART.test(w?.key ?? '') || !ID.test(w?.id ?? '')) errors.push(`withdrawn ${i}: needs kind, key and id`);
      if (!AUTHORIZED_REVIEWERS.includes(w?.by) || typeof w?.reason !== 'string' || !w.reason) errors.push(`withdrawn ${i}: needs an authorized reviewer (by) and a reason`);
    }
  }
  const a = m.assignments ?? {};
  for (const [kind, category] of Object.entries(ASSIGNMENT_KINDS)) {
    const map = a[kind] ?? {};
    if (typeof map !== 'object' || Array.isArray(map)) { errors.push(`assignments.${kind} must be an object`); continue; }
    for (const [key, value] of Object.entries(map)) {
      if (!KEYPART.test(key)) errors.push(`assignments.${kind}: invalid key ${key}`);
      for (const id of assignedIds(value)) {
        const e = ids.get(id);
        if (!e) errors.push(`assignments.${kind}.${key}: unknown entry ${id}`);
        else if (e.category !== category) errors.push(`assignments.${kind}.${key}: ${id} is not ${category} art`);
      }
      if (typeof value === 'object' && value) for (const s of Object.keys(value)) if (s !== 'default' && !SEASONS.includes(s)) errors.push(`assignments.${kind}.${key}: variant must be default or a season`);
    }
  }
  // Named-character uniqueness: one portrait, one actor. Pool portraits are never assigned to named characters.
  const owner = new Map();
  for (const [actor, value] of Object.entries(a.actors ?? {})) for (const id of assignedIds(value)) {
    if (owner.has(id) && owner.get(id) !== actor) errors.push(`portrait ${id} is assigned to both ${owner.get(id)} and ${actor}; named characters never share a portrait`);
    owner.set(id, actor);
    if (ids.get(id)?.tags?.pool) errors.push(`portrait ${id} is a crowd-pool portrait and cannot be assigned to a named character`);
  }
  return errors;
}

export const assignedIds = v => typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).filter(x => typeof x === 'string') : [];

// 32-bit FNV-1a; deterministic in every JavaScript runtime.
export function stableHash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

// Rendezvous (highest-random-weight) choice: stable for a key, and new candidates only take the keys they win.
export function stablePick(candidates, key) {
  let best = null, score = -1;
  for (const e of candidates) {
    const s = stableHash(`${key}|${e.id}`);
    if (s > score || (s === score && e.id < best.id)) { best = e; score = s; }
  }
  return best;
}

// Index a validated manifest for lookups. Only approved entries take part.
export function indexCinematic(m) {
  const byId = new Map(), byCategory = Object.fromEntries(CATEGORIES.map(c => [c, []]));
  for (const e of m?.entries ?? []) if (e.approval?.status === 'approved') { byId.set(e.id, e); if (!scoped(e)) byCategory[e.category]?.push(e); }
  const assignedPortraits = new Set(Object.values(m?.assignments?.actors ?? {}).flatMap(assignedIds));
  return {byId, byCategory, assignments: m?.assignments ?? {}, assignedPortraits};
}

const resolveAssigned = (lib, value, season) => {
  if (value == null) return null;
  const id = typeof value === 'string' ? value : (season && value[season]) ?? value.default;
  return id ? lib.byId.get(id) ?? null : null;
};

// Walk the fallback tiers; each tier lists tag constraints. A tag that the entry leaves unset is a wildcard only
// for `season` (seasonless art suits every season); all other constraints must match exactly.
// Regional suitability: when the caller knows the kingdom, art tagged for a different kingdom never appears, at any
// tier (a desert citadel must not illustrate a Westmark fortress). Untagged art stays usable everywhere.
function tiered(entries, tiers, key, season, kingdom) {
  if (kingdom) entries = entries.filter(e => e.tags?.kingdom == null || e.tags.kingdom === kingdom);
  for (const tier of tiers) {
    const want = Object.entries(tier).filter(([, v]) => v != null);
    if (want.length !== Object.keys(tier).length) continue; // a constraint the caller cannot supply: skip the tier
    const fit = entries.filter(e => want.every(([k, v]) => e.tags?.[k] === v) && (!season || e.tags?.season == null || e.tags.season === season));
    if (fit.length) return stablePick(fit, key);
  }
  return null;
}

// Portrait of a specific (named) character. `canSee(actorId)` is required; minors, concealed heirs and anyone
// the viewer may not see get null, exactly as if no portrait existed.
export function portraitFor(lib, actorId, {canSee, season} = {}) {
  if (typeof canSee !== 'function' || typeof actorId !== 'string' || !canSee(actorId)) return null;
  return resolveAssigned(lib, lib.assignments.actors?.[actorId], season);
}

// Unnamed crowd figures only (never a named character): a stable pick from the pool for this seed.
export function crowdPortrait(lib, seed, {kingdom} = {}) {
  const pool = lib.byCategory.portrait.filter(e => e.tags?.pool === true && !lib.assignedPortraits.has(e.id) && !restricted(e));
  return tiered(pool, [{kingdom}, {}], `crowd:${seed}`, null, kingdom);
}

export function settlementIllustration(lib, place, {season} = {}) {
  if (!place?.id) return null;
  const kingdom = place.kingdom ?? place.culture, placeType = place.type, terrain = place.terrain;
  return resolveAssigned(lib, lib.assignments.places?.[place.id], season) ?? tiered(lib.byCategory.settlement,
    [{kingdom, placeType, season}, {kingdom, placeType}, {kingdom, terrain, season}, {kingdom, terrain}, {kingdom, season}, {kingdom}, {placeType}, {terrain}],
    `place:${place.id}`, season, kingdom);
}

export function dialogueBackground(lib, {venue, placeId, kingdom, season, time} = {}) {
  if (!VENUES.includes(venue)) return null;
  return resolveAssigned(lib, placeId ? lib.assignments.venues?.[`${placeId}:${venue}`] : null, season) ?? tiered(lib.byCategory['dialogue-background'],
    [{venue, kingdom, time}, {venue, kingdom}, {venue, time}, {venue}], `venue:${placeId ?? kingdom ?? ''}:${venue}`, season, kingdom);
}

export function landscape(lib, {regionId, kingdom, terrain, season} = {}) {
  const a = lib.assignments.landscapes ?? {};
  return resolveAssigned(lib, regionId ? a[regionId] : null, season) ?? tiered(lib.byCategory.landscape,
    [{kingdom, terrain, season}, {kingdom, season}, {terrain, season}, {season}, {kingdom}, {}], `landscape:${regionId ?? kingdom ?? ''}:${season ?? ''}`, season, kingdom);
}

export function historicalIllustration(lib, event, {kingdom} = {}) {
  if (!event) return null;
  const eventType = EVENT_TYPES.includes(event.type) ? event.type : 'chronicle';
  return resolveAssigned(lib, event.id != null ? lib.assignments.events?.[`chronicle:${event.id}`] : null) ?? tiered(lib.byCategory.historical,
    [{eventType, kingdom}, {eventType}, {eventType: 'chronicle', kingdom}, {eventType: 'chronicle'}], `event:${eventType}:${event.id ?? ''}`, null, kingdom);
}

// The arrival panel explicitly bound to a place (assignments.arrivals), or null. No fallback: callers keep the
// place's own settlement illustration when there is none.
export function arrivalPanel(lib, placeId, {season} = {}) {
  return typeof placeId === 'string' ? resolveAssigned(lib, lib.assignments.arrivals?.[placeId], season) : null;
}
