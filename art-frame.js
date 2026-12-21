// ArtFrame (lane #37): one holder for approved artwork anywhere in the game. Portraits and conversations, castles,
// cities, villages and taverns, encounters, historical events, weapons, equipment and heirlooms, religious sites and
// landmarks all go through the same component: a framed, responsive, lazy <figure> at the kind's aspect ratio, with
// the entry's focal point kept in view, a caption for provenance or scope, and a graceful fallback.
//
//   import {artFrame, mountPortrait, frameSpec} from '/art-frame.js';
//   host.append(artFrame(art.settlement(place), {kind: 'settlement', alt: place.name}) ?? '');   // null: nothing
//   host.append(artFrame(null, {kind: 'item', alt: 'Sword of Delmont', fallback: () => iconSvg}));   // fallback frame
//   mountPortrait(host, actorId, {kind: 'avatar', size: 48, fallback: portraitSVG(actorId)});    // procedural first
//
// Rules (do not weaken):
// - Art comes only from the public catalogue (approved by Rowan or Merlin; cinematic-ui.js lookups) or from the
//   server-gated portrait endpoint. ArtFrame never looks anything up itself and never substitutes other art: the
//   fallback is the caller's procedural drawing or nothing. An entry that says it is not approved is refused.
// - Scoped (conditionally approved) art arrives only through an explicit binding; its scope note is shown.
// - Portraits fail closed: a 404 (no portrait, a minor, a concealed or hidden person) keeps the fallback, exactly as
//   if no portrait existed. Nothing about the person is put in the request beyond the actor id.
// - A dev preview (art.preview) is always stamped UNAPPROVED PREVIEW in its caption.
// Renderer independent: plain DOM, a `doc` can be injected (tests, other documents). No CSS file needed.

// aspect [w, h]; fit cover|contain; focal default (0..1) when the entry has none.
export const ART_KINDS = Object.freeze({
  portrait: {aspect: [4, 5], fit: 'cover', focal: {x: .5, y: .22}, sizes: '(max-width: 700px) 60vw, 320px'},
  conversation: {aspect: [1, 1], fit: 'cover', focal: {x: .5, y: .2}, sizes: '160px'},
  avatar: {aspect: [1, 1], fit: 'cover', focal: {x: .5, y: .2}, sizes: '96px'}, // small list thumbnails
  settlement: {aspect: [16, 9], fit: 'cover', focal: {x: .5, y: .5}, sizes: '(max-width: 700px) 100vw, 900px'},
  banner: {aspect: [21, 9], fit: 'cover', focal: {x: .5, y: .5}, sizes: '(max-width: 700px) 100vw, 900px'},
  venue: {aspect: [16, 9], fit: 'cover', focal: {x: .5, y: .5}, sizes: '(max-width: 700px) 100vw, 900px'},
  encounter: {aspect: [16, 9], fit: 'cover', focal: {x: .5, y: .45}, sizes: '(max-width: 700px) 100vw, 900px'},
  historical: {aspect: [3, 2], fit: 'cover', focal: {x: .5, y: .5}, sizes: '(max-width: 700px) 100vw, 720px'},
  item: {aspect: [1, 1], fit: 'contain', focal: {x: .5, y: .5}, sizes: '(max-width: 700px) 50vw, 320px'},
  landmark: {aspect: [16, 9], fit: 'cover', focal: {x: .5, y: .5}, sizes: '(max-width: 700px) 100vw, 900px'},
});
// Everyday names for the kinds (a castle is a settlement picture, a weapon an item, a chapel a venue ...).
export const KIND_ALIASES = Object.freeze({
  castle: 'settlement', fortress: 'settlement', city: 'settlement', town: 'settlement', village: 'settlement', arrival: 'banner',
  tavern: 'venue', hall: 'venue', 'great-hall': 'venue', chapel: 'venue', interior: 'venue',
  event: 'historical', history: 'historical', battle: 'encounter',
  weapon: 'item', equipment: 'item', armour: 'item', armor: 'item', heirloom: 'item',
  'religious-site': 'landmark', shrine: 'landmark', monument: 'landmark', face: 'portrait',
});

export function resolveKind(kind) {
  const name = Object.hasOwn(ART_KINDS, kind ?? '') ? kind : Object.hasOwn(KIND_ALIASES, kind ?? '') ? KIND_ALIASES[kind] : 'settlement';
  return {name, ...ART_KINDS[name]};
}

const unit = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const validFocal = f => f && unit(f.x) && unit(f.y) ? f : null;
const pct = v => Math.round(v * 1000) / 10 + '%';
export const focalPosition = (art, spec, override) => { const f = validFocal(override) ?? validFocal(art?.focal) ?? spec.focal; return pct(f.x) + ' ' + pct(f.y); };

// Art the frame may show: a servable public entry that does not say it is unapproved.
export function showable(art) {
  if (!art || typeof art !== 'object' || typeof art.src !== 'string' || !art.src) return false;
  if (art.approval && art.approval.status !== 'approved') return false;
  return true;
}

export const srcsetOf = art => (Array.isArray(art?.srcset) ? art.srcset : []).filter(s => s && s.url && s.width > 0).map(s => `${s.url} ${s.width}w`).join(', ');

// Everything the DOM needs, as data (pure; tested without a browser). null when there is no showable art.
export function frameSpec(art, {kind, alt, caption, sizes, focal, fit, eager = false} = {}) {
  const spec = resolveKind(kind);
  if (!showable(art)) return null;
  const note = art.preview ? 'UNAPPROVED PREVIEW \u00b7 ' + (caption ?? art.note ?? 'not accepted by Rowan or Merlin') : caption ?? null;
  return {
    kind: spec.name, aspect: spec.aspect[0] + ' / ' + spec.aspect[1], ratio: spec.aspect[0] / spec.aspect[1],
    fit: fit === 'contain' || fit === 'cover' ? fit : spec.fit, position: focalPosition(art, spec, focal),
    src: art.src, srcset: srcsetOf(art), sizes: sizes ?? spec.sizes, width: art.width ?? null, height: art.height ?? null,
    alt: alt ?? art.alt ?? '', caption: note, placeholder: /^#[0-9a-f]{6}$/i.test(art.placeholder ?? '') ? art.placeholder : null,
    loading: eager ? 'eager' : 'lazy', preview: !!art.preview,
  };
}

function fallbackNode(fallback, doc) {
  const f = typeof fallback === 'function' ? fallback() : fallback;
  if (f == null || f === false) return null;
  if (typeof f === 'string') { const span = doc.createElement('span'); span.className = 'artFrameFallback'; span.innerHTML = f; return span; } // caller's own procedural SVG
  return f;
}

// The frame. `size` (px) fixes the width (thumbnails); `maxHeight` (CSS length) caps the height while keeping the
// whole picture at the kind's aspect (the frame narrows and centres instead of cropping more); `height` (CSS length)
// is a fixed-height strip (full width, cover, focal point kept). Returns the fallback (framed the same way) when
// there is no showable art, or null when there is no fallback either.
export function artFrame(art, opts = {}) {
  const doc = opts.doc ?? globalThis.document;
  if (!doc) return null;
  const s = frameSpec(art, opts), spec = resolveKind(opts.kind);
  const fig = doc.createElement('figure');
  fig.className = ['artFrame', 'artFrame--' + spec.name, opts.className].filter(Boolean).join(' ');
  fig.dataset.kind = spec.name;
  const box = doc.createElement('div'); box.className = 'artFrameBox';
  const ratio = spec.aspect[0] / spec.aspect[1];
  fig.style.cssText = 'margin:0;position:relative;overflow:hidden;' + (opts.size ? `width:${opts.size}px;flex:0 0 ${opts.size}px;` : '') + (opts.frameStyle ?? '');
  box.style.cssText = 'position:relative;overflow:hidden;margin:0 auto;' + (opts.height ? `width:100%;height:${opts.height};` : `aspect-ratio:${spec.aspect[0]} / ${spec.aspect[1]};width:100%;`)
    + (opts.maxHeight && !opts.height ? `max-width:calc(${opts.maxHeight} * ${ratio.toFixed(4)});` : '');
  fig.append(box);
  const fallback = () => { const n = fallbackNode(opts.fallback, doc); if (!n) return false; if (n.style) n.style.cssText += ';display:block;width:100%;height:100%'; box.replaceChildren(n); fig.dataset.art = 'fallback'; return true; };
  if (!s) { if (!fallback()) return null; return fig; }
  if (s.placeholder) { box.style.backgroundColor = s.placeholder; fig.style.backgroundColor = s.placeholder; }
  const img = doc.createElement('img');
  img.className = ['artFrameImg', opts.imgClassName].filter(Boolean).join(' ');
  img.alt = s.alt; if (s.width) img.width = s.width; if (s.height) img.height = s.height;
  img.loading = s.loading; img.decoding = 'async';
  if (s.srcset) { img.srcset = s.srcset; img.sizes = s.sizes; }
  img.src = s.src;
  img.style.cssText = `display:block;width:100%;height:100%;object-fit:${s.fit};object-position:${s.position}`;
  img.addEventListener?.('error', () => { if (!fallback()) fig.remove?.(); }, {once: true}); // broken file: the procedural drawing or nothing
  box.append(img);
  fig.dataset.art = s.preview ? 'preview' : 'approved';
  if (s.caption) {
    const cap = doc.createElement('figcaption'); cap.className = 'artFrameCaption' + (s.preview ? ' artFrameCaption--preview' : ''); cap.textContent = s.caption;
    cap.style.cssText = 'position:absolute;left:8px;bottom:8px;max-width:calc(100% - 16px);font-size:12px;line-height:1.3;padding:3px 8px;border-radius:6px;background:#000b;color:#f1e6cc' + (s.preview ? ';border:1px solid #d9a441;color:#ffd98a' : '');
    fig.append(cap);
  }
  return fig;
}

// The viewer's copy of a named person's approved portrait from the server-gated endpoint, or null (404 = none, or
// not for this viewer: minors, concealed or hidden people). Fail closed on every error.
export async function portraitArt(actorId, token, {fetchImpl = globalThis.fetch} = {}) {
  if (typeof actorId !== 'string' || !actorId) return null;
  try {
    const r = await fetchImpl('/cinematic/portrait/' + encodeURIComponent(actorId), {headers: token ? {Authorization: 'Bearer ' + token} : {}});
    if (!r.ok) return null;
    const {portrait} = await r.json();
    return showable(portrait) ? portrait : null;
  } catch { return null; }
}

// Portrait holder: the fallback (procedural portrait) at once, then the approved portrait if the server gives one.
// `art` may be a promise of portrait art (a page-level cache) so one request serves every holder of that person.
export function mountPortrait(host, actorId, {kind = 'avatar', size, alt = '', fallback, art, token, doc = globalThis.document, fetchImpl, round = 8} = {}) {
  if (!host || !doc) return Promise.resolve(null);
  const frame = opts => artFrame(opts.art, {kind, size, alt, fallback, doc, eager: true, frameStyle: `border-radius:${round}px;`});
  const first = frame({art: null}); if (first) { host.replaceChildren(first); host.dataset.face = 'procedural'; }
  return Promise.resolve(art ?? portraitArt(actorId, token, {fetchImpl})).then(p => {
    if (!p || !host.isConnected) return null;
    const f = frame({art: p}); if (!f) return null;
    host.replaceChildren(f); host.dataset.face = 'assigned'; return f;
  }).catch(() => null);
}
