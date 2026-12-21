// Browser helper for cinematic artwork: lazy, responsive, placeholder-first images. Renderer independent: it
// builds plain <img>/<div> elements that any UI (DOM menus, Phaser overlays, dialogue panels) can host.
//
//   import {loadCinematic, cinematicImage, cinematicBackground, portraitImage} from '/cinematic-ui.js';
//   const art = await loadCinematic();                       // public catalogue (cached, revalidated by ETag)
//   panel.append(cinematicImage(art.settlement(place, {season}), {sizes: '(max-width: 700px) 100vw, 50vw'}));
//   cinematicBackground(dialogueEl, art.dialogue({venue: 'tavern', placeId, kingdom, season}));
//   const img = await portraitImage(actorId, token);        // null when there is none or the viewer may not see it
import {indexCinematic, settlementIllustration, dialogueBackground, landscape, historicalIllustration, crowdPortrait, arrivalPanel} from './cinematic-assign.js?v=3';

let cataloguePromise = null;

// The public catalogue's entries are already in "public" form (src/srcset/placeholder); reshape them so the shared
// assignment rules can index them, then expose the lookups.
export function loadCinematic({fetchImpl = globalThis.fetch} = {}) {
  cataloguePromise ??= fetchImpl('/cinematic/manifest.json', {cache: 'no-cache'}).then(r => r.ok ? r.json() : {entries: [], assignments: {}}).catch(() => ({entries: [], assignments: {}})).then(fromCatalogue);
  return cataloguePromise;
}

export function fromCatalogue(cat) {
  const lib = indexCinematic({entries: (cat.entries ?? []).map(e => ({...e, approval: {status: 'approved', ...(e.note ? {scope: e.note} : {})}})), assignments: {...(cat.assignments ?? {}), actors: {}}});
  return {
    lib,
    settlement: (place, o) => settlementIllustration(lib, place, o),
    arrival: (placeId, o) => arrivalPanel(lib, placeId, o), // explicitly bound arrival panel; its scope note is art.note
    dialogue: o => dialogueBackground(lib, o),
    landscape: o => landscape(lib, o),
    historical: (event, o) => historicalIllustration(lib, event, o),
    crowd: (seed, o) => crowdPortrait(lib, seed, o)
  };
}

// One picker for a settlement's illustration, shared by the town header (settlement-client.js) and the atlas place
// card (inspect-ui.js), so both show the same approved picture for the same place. `region` carries the kingdom name
// and season the player may already see; kingdom tags apply only to the six named kingdoms.
export const CINE_KINGDOMS = ['Yamamah', 'Ashford', 'Northreach', 'Valewood', 'Dunmere', 'Westmark'];
export function settlementArtFor(art, place, region) {
  if (!art || !place?.id) return null;
  const kingdom = CINE_KINGDOMS.includes(region?.name) ? region.name : undefined;
  return art.settlement({id: place.id, type: place.type, terrain: place.terrain ?? undefined, kingdom}, {season: region?.season ?? undefined}) ?? null;
}
// The atlas card: only for a settlement the server has already shown this player (/inspect answered), never for a
// kingdom or a building inside one. null keeps the card as it was.
const CARD_TYPES = new Set(['city', 'fiefdom', 'fortress', 'village', 'religious']);
export function atlasPlaceArt(art, v) {
  if (!v?.place?.id || v.place.building || !CARD_TYPES.has(v.place.type)) return null;
  return settlementArtFor(art, v.place, v.kingdom);
}

const srcsetOf = art => (art.srcset ?? []).map(s => `${s.url} ${s.width}w`).join(', ');

// <img> with native lazy loading, async decoding, intrinsic size (no layout shift) and a placeholder colour.
export function cinematicImage(art, {sizes = '100vw', alt, className = 'cinematic-art', eager = false, doc = globalThis.document} = {}) {
  if (!art || !doc) return null;
  const img = doc.createElement('img');
  img.className = className;
  img.alt = alt ?? art.alt ?? '';
  img.width = art.width; img.height = art.height;
  img.loading = eager ? 'eager' : 'lazy';
  img.decoding = 'async';
  if (art.srcset?.length) { img.srcset = srcsetOf(art); img.sizes = sizes; }
  img.src = art.src;
  if (art.placeholder) img.style.backgroundColor = art.placeholder;
  img.style.objectFit = 'cover';
  img.addEventListener('error', () => img.remove(), {once: true}); // fall back to whatever the UI drew underneath
  return img;
}

// Background art for dialogue/scene panels: placeholder colour immediately, the image only once the element is
// near the viewport. Picks the smallest derivative at least as wide as the element (times devicePixelRatio).
export function cinematicBackground(el, art, {win = globalThis.window} = {}) {
  if (!el || !art) return () => {};
  if (art.placeholder) el.style.backgroundColor = art.placeholder;
  el.style.backgroundSize = 'cover'; el.style.backgroundPosition = 'center';
  const apply = () => {
    const want = (el.clientWidth || 768) * (win?.devicePixelRatio || 1);
    const pick = [...(art.srcset ?? [])].sort((a, b) => a.width - b.width).find(s => s.width >= want) ?? art.srcset?.at(-1) ?? {url: art.src};
    el.style.backgroundImage = `url("${pick.url}")`;
  };
  if (!win?.IntersectionObserver) { apply(); return () => {}; }
  const io = new win.IntersectionObserver(items => { if (items.some(i => i.isIntersecting)) { apply(); io.disconnect(); } }, {rootMargin: '200px'});
  io.observe(el);
  return () => io.disconnect();
}

// Named-character portrait via the authenticated endpoint. The server applies the privacy rule; a 404 means
// "no portrait for you", and the caller keeps the procedural portrait.
export async function portraitImage(actorId, token, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  try {
    const r = await fetchImpl('/cinematic/portrait/' + encodeURIComponent(actorId), {headers: token ? {Authorization: 'Bearer ' + token} : {}});
    if (!r.ok) return null;
    const {portrait} = await r.json();
    return cinematicImage(portrait, {sizes: '160px', ...options});
  } catch { return null; }
}
