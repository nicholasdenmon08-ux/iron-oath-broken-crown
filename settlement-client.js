// Graphical settlement (graphics-011, first milestone) on the shared Phaser layer (game-engine.js).
// One canonical settlement as an interactive tilemap: selectable buildings, the real people who are
// present walking its lanes, the player's own character, a tavern or library interior reached by a scene
// transition, weather, chimney smoke and a hearth, and an equipment interface. Every fact comes from
// GET /settlement, /exploration and /state; every action is an existing route. The DOM list beside the
// canvas mirrors the scene for keyboards and screen readers, and is the whole UI if WebGL fails.
import {TILE, refitIfCollapsed, refitToStage, drawProblem, createGame, loadPhaser, loadSheets, cameraRig, walker, weather, chimneySmoke, hearthFire, metrics} from './game-engine.js?v=11';
import {SHEETS, settlementMap, interiorMap, walkPath, frameFor, tintFor, ITEM_ICONS} from './settlement-map.js?v=6';
import {portraitSVG as portraitSVG0, describePerson, rng} from './settlement-art.js?v=3';
import {isoLayout} from './iso-layout.js?v=5';
import {mountRerouteBanner} from './reroute-banner.js?v=1';
import {roadStopCard} from './road-encounter-card.js?v=2';
import {buildIsoTown, prepaintTown} from './iso-town.js?v=26';
import {entryFor, roleOf, bearsArms, shieldSvg} from './town-selection.js?v=2';
import {BAKED_MANIFEST, BAKED_KINGDOMS, validateBakedManifest, bakedNeeds, bakedUrl, bakedTextureKey, bakedShadowKey, bakedShadowUrl, bakedGround, bakedGroundKey, bakedGroundUrl, bakedTiles, bakedTileKey, bakedTileUrl, TILE_KINDS, bakedLightSet, bakedLightView} from './baked-kit.js?v=4';
import {styleFor} from './regional-styles.js?v=2';
import {paintRoom, assignSpots, figureHeightAt, ROOM_KINDS} from './interior-art.js?v=6';
import {paintFigure, ROLE} from './iso-painter.js?v=8';
import {FIG, initFigureArt, drawFigureArt, bakeFigureStrip, approvedPortrait, figureKind, roleLabel, markerHTML, markerDataURL, professionIds} from './figure-art.js?v=3'; // lane #54: no stick figures (flag-gated)

let instance = null, PH = null, refreshing = null;
// Painted art outlives a settlement's scene: revisiting (or returning to the previous place) only re-uploads it.
// iso-town.js keeps place-specific art for the current and previous settlement; shared kingdom art stays.
const isoCache = new Map(), camMemory = {};
// Baked architecture kit manifest: fetched once per page, only for kingdoms that use the kit; any failure means canvas art.
let bakedManifest = null;
const loadBaked = kingdom => !BAKED_KINGDOMS.includes(kingdom) ? Promise.resolve(null) : (bakedManifest ??= fetch(BAKED_MANIFEST).then(r => r.ok ? r.json() : null).then(m => m && !validateBakedManifest(m).length ? m : null).catch(() => null));
// Re-read the authoritative view (after travel, a new day, an encounter). Coalesces bursts of refreshes and
// defers any within 4 s of the last load until that window has passed (never drops it), to stay well inside
// the API rate limit.
// now: the player has moved, so what is on screen is wrong: read again at once instead of waiting out the pause between refreshes.
export function refreshSettlement(now = false) {
  if (now && instance) return instance.reload().catch(e => console.warn('settlement refresh', e));
  if (!instance || refreshing) return refreshing;
  const wait = 4000 - (performance.now() - instance.loadedAt);
  if (wait > 0) { const inst = instance; return refreshing = new Promise(r => setTimeout(r, wait)).then(() => { refreshing = null; return instance === inst ? refreshSettlement() : null; }); }
  return refreshing = instance.reload().catch(e => console.warn('settlement refresh', e)).finally(() => { refreshing = null; });
}
// The newest request wins: a settlement still loading when another is chosen is abandoned at its next
// checkpoint and never starts a game, so two scenes can never run (or paint) at once.
let mountSeq = 0;
export async function mountSettlement(host, ctx) {
  const seq = ++mountSeq;
  if (instance && instance.placeId === ctx.placeId) { instance.attach(host, ctx); await refreshSettlement(true); return instance; }
  instance?.destroy(); instance = null;
  for (const stale of host.querySelectorAll('.ioTown')) stale.remove();
  const made = await createInstance(host, {...ctx, isCurrent: () => seq === mountSeq});
  if (seq !== mountSeq) { made.destroy(); return instance; }
  instance = made;
  return instance;
}

// Styles for the people rows and the empty-room card (scoped class names; injected once, no shared stylesheet edit).
if (typeof document !== 'undefined' && !document.getElementById('ioTownPeopleCss')) document.head.append(Object.assign(document.createElement('style'), {id: 'ioTownPeopleCss', textContent:
  '.ioTownWhoRow{display:flex;align-items:center;gap:.6rem;margin:.35rem 0;flex-wrap:wrap}.ioTownWhoPic svg{display:block;border-radius:8px}.ioTownWhoText{display:flex;flex-direction:column;flex:1 1 12rem;min-width:0}' +
  '.ioTownWhoText span{opacity:.8;font-size:.92em}.ioTownEmpty{padding:.6rem .8rem;margin:.4rem 0}.ioTownRole{font-style:italic;opacity:.85;margin:.1rem 0}.ioTownOutcome{border-left:3px solid #a88a4c;padding-left:.6rem;margin-top:.5rem}'}));
// Assigned portraits (assets/cinematic, cinematic-assign.js explicit actor assignments) replace the procedural face
// once loaded; a 404 (no portrait, or not visible to you) keeps the unique procedural portrait. One request per
// person per page; the image keeps its own capability URL.
const faces = new Map();
// "Ser Aldric McCray" -> "Ser Aldric"; "Anselm Vosper" -> "Anselm". Buttons stay short without cutting a title off.
const TITLES = /^(Ser|Sir|Lord|Lady|Dame|Brother|Sister|Father|Mother|Master|Mistress|King|Queen|Prince|Princess)$/;
const shortName = n => { const w = String(n ?? '').split(' '); return TITLES.test(w[0]) && w[1] ? w[0] + ' ' + w[1] : w[0]; };
// Why speaking is not possible now, or null: the server's own decision (conversation-access.js) and its reason.
const talkBlocked = p => { const t = p?.talk; if (!t) return null;
  if (t.minor) return 'Conversations with minors are not available.';
  if (t.today) return 'You have already spoken today. Again tomorrow.';
  if (t.allowed === false) return t.reason + (t.code === 'trust' && t.needed ? ' (needs trust ' + t.needed + ', currently ' + t.trust + ')' : '');
  if (t.allowed == null && t.trust < t.needed) return 'Needs trust ' + t.needed + ' (currently ' + t.trust + '). Trust grows through hospitality, shared meals and introductions.';
  return null; };
// A visible but unavailable action: disabled button plus the reason and what unlocks it, linked for screen readers.
let whyN = 0;
function disabledAction(parent, label, why) {
  const id = 'ioWhy' + (++whyN), b = el('button', {type: 'button', className: 'ioTownAct', textContent: label, disabled: true}), r = el('span', {className: 'ioTownWhy', id, textContent: why});
  b.setAttribute('aria-describedby', id); r.style.cssText = 'display:block;font-size:12px;opacity:.8;margin-top:2px;max-width:22em';
  parent.append(el('span', {className: 'ioTownWhyWrap'}, b, r));
}
// Every picture goes through the universal holder (art-frame.js, lane #37): one portrait request per person per page
// (the server applies approval and privacy; a 404 keeps the procedural face), framed by kind.
const artFrameLib = () => import('/art-frame.js?v=1');
const sessionToken = () => { try { return sessionStorage.getItem('token') ?? localStorage.getItem('token'); } catch { return null; } };
function portraitArtFor(id) {
  if (!faces.has(id)) faces.set(id, artFrameLib().then(f => f.portraitArt(id, sessionToken())).catch(() => null));
  return faces.get(id);
}
// The host already shows the procedural portrait; it stays unless an approved portrait arrives (avatar kind, 1:1).
function realFace(host, id, size) {
  if (!id) return;
  artFrameLib().then(f => f.mountPortrait(host, id, {kind: 'avatar', size, art: portraitArtFor(id)})).catch(() => {});
}
// lane #54: with the flag on the procedural face drawings become role markers (never a fabricated person)
// Lane #63: the player's own actor (/state) keeps careers as an object map ({farmer: {active, xp, level}}); every renderer
// (iso-town, interiors, figure-art, iso-painter ROLE, settlement-map frameFor) is handed the person with an array of ids.
const asFigure = a => a ? {...a, professions: professionIds(a)} : a;
const portraitSVG = (idOrP, o = {}) => !FIG.on ? portraitSVG0(idOrP, o) : markerHTML(typeof idOrP === 'object' ? idOrP : {id: idOrP, professions: o.professions ?? []}, {size: o.size ?? 96}).replace(/^<img/, '<img data-marker="1"');
// A loaded <img> of the person's approved portrait (same cached request as realFace), else their procedural one.
function faceImage(o) {
  const load = src => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
  return portraitArtFor(o.id).then(art => art ? load(art.src) : null)
    .then(im => im ?? load(FIG.on ? markerDataURL({id: o.id, professions: o.professions ?? []}, {size: 160}) : 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(portraitSVG(o.id, {age: o.age ?? 35, name: o.name, size: 160}))));
}
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const VENUES = ['tavern', 'library'];
// The town's own buildings a visitor can step into (settlement-interiors.js). Walking in and out is local
// movement: a read of who is inside, never an action, so no time passes.
const INSIDE = ['smithy', 'chapel', 'barracks', 'keep', 'hall', 'house', 'stable'];
// Buildings drawn as painted rooms (interior-art.js) instead of the tile room; the tavern and a town
// library are painted too; the Grand Library keeps its tile map, whose three rooms are its controls.
const PAINTED = new Set(INSIDE);
const WHO = {smithy: /artisan|miner/, chapel: /clergy|seer|physician/, barracks: /soldier|swordsman/, keep: /soldier|swordsman|household|diplomat/, hall: /household|diplomat|scholar/, house: /./, stable: /explorer|soldier/, tavern: /innkeeper/};
// Cinematic artwork (approved by Rowan or Merlin only; the public catalogue holds nothing else): the settlement's
// illustration in town, the venue's scene inside. Lazy, placeholder-first; absent art leaves the header unchanged.
const CINE_KINGDOMS = ['Yamamah', 'Ashford', 'Northreach', 'Valewood', 'Dunmere', 'Westmark']; // = cinematic-ui.js CINE_KINGDOMS
let cineLib = null, cineShown = null;
// Inside a building the approved collection supplies a backdrop by venue (assigned per place where one exists).
// It is a picture, labelled as such; the people and actions stay live, clickable UI over it.
const BACKDROP_VENUE = {keep: 'council', hall: 'council', barracks: 'camp', stable: 'camp', smithy: 'forge', chapel: 'chapel', house: 'cottage'};
async function backdropFor(view, kind) {
  const venue = BACKDROP_VENUE[kind]; if (!venue) return null;
  cineLib ??= import('/cinematic-ui.js?v=4').then(async ui => ({ui, art: await ui.loadCinematic()}));
  const {art} = await cineLib, kingdom = CINE_KINGDOMS.includes(view.region?.name) ? view.region.name : undefined;
  return art.dialogue({venue, placeId: view.place.id, kingdom, season: view.region?.season}) ?? null;
}
const previewReqs = new Map(); // preview id -> promise of the dev preview entry or null (404 outside dev)
function artPreviewFor(placeId) {
  const id = new URLSearchParams(location.search).get('artPreview');
  if (!/^[a-z0-9-]{1,40}$/.test(id ?? '')) return Promise.resolve(null);
  if (!previewReqs.has(id)) previewReqs.set(id, fetch('/dev/art-preview/' + id + '.json', {cache: 'no-store'}).then(r => r.ok ? r.json() : null).then(j => j?.preview ?? null).catch(() => null));
  return previewReqs.get(id).then(p => p && p.preview === true && p.placeId === placeId ? p : null);
}
async function cinematicHeader(head, view, venue) {
  try {
    cineLib ??= import('/cinematic-ui.js?v=4').then(async ui => ({ui, art: await ui.loadCinematic()}));
    const [{ui, art}, AF] = await Promise.all([cineLib, artFrameLib()]);
    const kingdom = CINE_KINGDOMS.includes(view.region?.name) ? view.region.name : undefined, season = view.region?.season;
    // In town, a place's explicitly bound arrival panel (assignments.arrivals) comes first; its approval scope is shown
    // as the caption. Without one, the place's own settlement illustration, exactly as before.
    const pick = venue ? art.dialogue({venue: venue.type, placeId: view.place.id, kingdom, season})
      : art.arrival?.(view.place.id, {season}) ?? ui.settlementArtFor(art, view.place, view.region); // the same picker as the atlas place card (#36)
    // Dev only: ?artPreview=<id> shows an UNAPPROVED derivative in this real panel for Rowan or Merlin to judge. The
    // route is 404 unless the dev switch is on (art-preview-dev.js), so in production this is always null.
    const preview = venue ? null : await artPreviewFor(view.place.id);
    const isArrival = !venue && (preview != null || (pick != null && art.arrival?.(view.place.id, {season})?.id === pick.id));
    const shown = preview ?? pick;
    if (!shown || !head.isConnected) return;
    const key = shown.id + '|' + view.place.id;
    let fig = cineShown?.key === key ? cineShown.fig : null;
    if (!fig) {
      // arrival: the whole 21:9 banner (narrows and centres rather than cropping more); town and venue: the same
      // fixed-height strip as before. The scope note sits over the picture's lower edge, always legible.
      const caption = preview ? null : isArrival && pick.note ? 'Arrival illustration \u00b7 ' + pick.note : venue?.backdrop ? 'Backdrop illustration \u00b7 not an explorable room' : null;
      fig = AF.artFrame(shown, isArrival
        ? {kind: 'banner', alt: view.place.name, caption, maxHeight: 'clamp(140px, 30vh, 340px)', focal: shown.focal ?? {x: .5, y: .42}, className: 'ioCinematic', frameStyle: 'max-height:none;'}
        : {kind: venue ? 'venue' : 'settlement', alt: venue ? venue.name : view.place.name, caption, height: 'clamp(120px,22vh,260px)', className: 'ioCinematic'});
      if (!fig) return;
      cineShown = {key, fig};
    }
    head.querySelector('h3')?.after(fig);
  } catch (e) { console.warn('cinematic art unavailable', e); }
}

async function createInstance(host, ctx) {
  const started = performance.now(), trace = globalThis.__ioLoadTrace = {}, tr = k => { trace[k] = Math.round(performance.now() - started); };
  const root = el('section', {className: 'ioTown'}); root.setAttribute('aria-label', 'Settlement view');
  root.innerHTML = '<div class="ioTownHead"></div><div class="ioTownReturn"></div><div class="ioTownStage" tabindex="0" aria-label="Settlement scene. Arrow keys move you, or pan when you are not here. Plus and minus zoom. Enter uses the nearest door."></div><div class="ioTownPanel" aria-live="polite"></div><details class="ioTownList" open><summary>Places and people here</summary><div></div></details>';
  const head = root.querySelector('.ioTownHead'), retBox = root.querySelector('.ioTownReturn'), stage = root.querySelector('.ioTownStage'), panel = root.querySelector('.ioTownPanel'), list = root.querySelector('.ioTownList div');
  let tripOutcome = null; // #21: the last journey action's result, kept on the travelling card across re-renders
  let view = null, ex = null, map = null, room = null, venue = null, game = null, selected = null, destroyed = false, libView = null, inside = null, insideView = null;
  let talk = null; // a conversation in progress stays in the scene across re-reads and page renders until the player closes it
  const api = (p, b) => ctx.api(p, b);
  const self = {placeId: ctx.placeId, root, loadedAt: 0,
    attach(h, c) { ctx = c; if (root.parentNode !== h) h.append(root); },
    async reload() { await load(); },
    destroy() { destroyed = true; clearInterval(hourly); clearInterval(standing); try { game?.destroy(true); } catch {} root.remove(); if (instance === self) instance = null; }};
  // A game hour is 150 real seconds (one day per real hour): look again so people move on to their next task.
  const hourly = setInterval(() => { if (!destroyed && root.isConnected && !document.hidden && instance === self) refreshSettlement(); }, 150000);
  host.append(root);

  async function load() {
    self.loadedAt = performance.now();
    if (!knightProbed) { knightProbed = true; try { if ((await fetch('/knight/2d/status.json', {credentials: 'same-origin'})).ok) { const pd = await import('/paperdoll.js?v=4'); if (pd.K2D?.ok) knightPd = pd; } } catch {} } // lane #46 / rc-58: killed or no sprites = a 404, nothing changes
    view = await api('/settlement?place=' + encodeURIComponent(self.placeId)); ex = view.exploration ?? {}; // one request: the route includes your journey, encounter and company
    if (view.viewer.present && !myLook) try { const [ap, pd] = await Promise.all([api('/appearance'), import('/paperdoll.js?v=4')]); await pd.figureReady?.(ap); myLook = {ap, pd}; } catch (e) { console.warn('appearance unavailable', e); } // once per visit; the wardrobe announces changes
    await initFigureArt().catch(() => {}); // lane #54
    venue = view.establishments.find(e => e.id === view.viewer.venue && VENUES.includes(e.type)) ?? null;
    map = settlementMap(view);
    if (view.place.type === 'religious') for (const b of map.buildings) if (b.kind === 'stable' || b.kind === 'library') b.interactive = true; // the guest house and scriptorium serve visitors
    for (const b of map.buildings) if (b.kind === 'smithy' || b.kind === 'barracks' || b.kind === 'stable') b.interactive = true; // workplaces with people inside
    if (venue || !view.viewer.present) inside = null;
    insideView = null;
    if (inside) try { insideView = await api('/settlement-interior?place=' + encodeURIComponent(view.place.id) + '&building=' + encodeURIComponent(inside.id)); } catch (e) { inside = null; console.warn('interior', e.message); }
    if (insideView && PAINTED.has(insideView.building.kind)) { await lookUp(insideView.occupants.slice(0, 12).map(o => o.id)); if (!myLook?.pd && ![...looks.values()].some(x => x?.pd)) try { const pd = await import('/paperdoll.js?v=4'); looks.set('__pd', {pd, ap: null}); } catch {} } // figures through the appearance contract (paperdoll.js)
    if (FIG.on) await prefetchPortraits([...(insideView?.occupants ?? []).map(o => o.id), ...view.people.filter(p => p.present).slice(0, 40).map(p => p.id)]); // lane #54: approved portraits only
    libView = venue?.type === 'library' ? await api('/library?place=' + encodeURIComponent(venue.id)).catch(() => null) : null; // the Grand Library's seat has three rooms
    if (paintedVenue()) await lookUp(patronsHere().slice(0, 12).map(o => o.id));
    room = venue ? interiorMap(venue.type, venue.id, {grand: !!libView?.grand}) : inside ? interiorMap(inside.kind, view.place.id + ':' + inside.id) : null;
    renderReturn(); // P0 (lane 57): the way out never depends on the canvas
    const sig = JSON.stringify([mode(), inside?.id, view.life?.phase, (insideView?.occupants ?? []).map(o => o.id), view.people.map(p => p.schedule?.building), view.day, view.viewer, view.people.map(p => p.id + p.present), ex.encounter?.contact, ex.bout?.status, ex.bout?.round, ex.journey?.due, (ex.contacts ?? []).map(c => c.id), view.region.weather, view.region.season]);
    const changed = sig !== lastSig; lastSig = sig;
    // The cards can change while the street does not (an invitation, a new servant): then only the page above the scene is redrawn.
    const cards = JSON.stringify([ex.lodging, ex.retinue, view.castle, view.stewardship]), cardsChanged = cards !== lastCards; lastCards = cards;
    if (!changed && game && cardsChanged) renderHead();
    if (!changed && game) return; // nothing visible changed: keep the camera where the player left it
    renderHead(); renderList();
    if (!view.viewer.present && !venue && (!selected || !document.contains(panel.firstChild))) renderPublic();
    if ((venue || inside) && changed) renderInteriorPanel(); // the venue's actions do not wait for the interior scene to draw
    if (game && bakedBase && !venue && bakedLightView(bakedBase, lightSetNow()) !== baked) { baked = bakedLightView(bakedBase, lightSetNow()); await swapLightSet(); } // the hour or weather turned: change sprite sets in place
    if (game) show();
  }
  function lightSetNow() { return bakedLightSet(view.life?.phase, view.access === 'remote' ? 'clear' : String(view.region.weather ?? 'clear')); }
  // Round 5: load the new light set's textures into the running game, then (after the scene has restarted on them)
  // drop every baked colour/shadow texture the new set does not use, so memory stays one set deep.
  async function swapLightSet() {
    const needs = bakedNeeds(baked, isoLayout(view, map), view.access === 'remote' ? 'clear' : String(view.region.weather ?? 'clear')), mob = isCoarse(), keep = new Set();
    const one = (key, url) => new Promise(r => { keep.add(key); if (game.textures.exists(key)) return r(); const im = new Image(); im.onload = () => { if (!destroyed && !game.textures.exists(key)) game.textures.addImage(key, im); r(); }; im.onerror = () => r(); im.src = url; });
    await Promise.all(needs.flatMap(sp => [one(bakedTextureKey(sp, mob), bakedUrl(baked, sp, mob)), ...(sp.shadow ? [one(bakedShadowKey(sp), bakedShadowUrl(baked, sp))] : [])]));
    setTimeout(() => { if (destroyed || !game) return; for (const k of game.textures.getTextureKeys()) if (/^bks?1?:/.test(k) && !keep.has(k)) game.textures.remove(k); }, 1500);
  }
  // knightPd: lane #46 / rc-58, paperdoll.js once the approved 2D knight sprites loaded (K2D.ok); null otherwise
  let knightPd = null, knightProbed = false;
  const KNIGHT_LOOK = {worn: {torso: {part: 'plates', mat: 'steel'}, head: {part: 'greathelm', mat: 'steel'}}, body: {}, identity: {}};
  const knightStrip = (arms, {res = 1.5} = {}) => knightPd?.K2D?.ok ? knightPd.bakeTownStrip({...KNIGHT_LOOK, heraldry: arms}, {res}) : null;
  let lastCards = null, lastSig = null, myLook = null, libUi = null, returnTo = null; // returnTo: the building or venue just stepped out of (lane 34d)
  // Appearance of the people inside (GET /appearance?id=, the character-rendering contract), kept for the visit.
  const looks = new Map();
  async function lookUp(ids) {
    const need = ids.filter(id => !looks.has(id)); if (!need.length) return;
    let pd = myLook?.pd; try { pd ??= await import('/paperdoll.js?v=4'); } catch { pd = null; }
    await Promise.all(need.map(id => api('/appearance?id=' + encodeURIComponent(id)).then(async ap => { if (ap) await pd?.figureReady?.(ap); looks.set(id, pd && ap ? {ap, pd} : null); }).catch(() => looks.set(id, null))));
  }
  const portraitOf = new Map(); // lane #54: id -> loaded approved portrait (null when none is approved)
  const prefetchPortraits = ids => Promise.all([...new Set(ids)].filter(id => !portraitOf.has(id)).map(id => approvedPortrait(id).then(im => portraitOf.set(id, im)).catch(() => portraitOf.set(id, null))));
  const lookChanged = () => { if (!root.isConnected) return window.removeEventListener('io:appearance-changed', lookChanged); myLook = null; lastSig = null; };
  window.addEventListener('io:appearance-changed', lookChanged);
  const mode = () => venue || inside ? 'interior' : 'town';
  // P0 soft-lock (lane 57): a real DOM button, outside the canvas and Phaser, present whenever the viewer is in a venue or a
  // building (also on the "Scene could not be drawn" card and after a reload). It is the existing exit and nothing new:
  // a venue (tavern, library) leaves by POST /personal-travel to the place (as the "Leave" list item does), a building
  // steps out locally (no server call).
  let retKey = null;
  function returnToStreets() { if (venue) { returnTo = venue.id; return api('/personal-travel', {destination: view.place.id}); } return leaveBuilding(); }
  function renderReturn() {
    const key = venue ? 'v:' + venue.id : inside ? 'i:' + inside.id : null;
    if (key === retKey && (!key || retBox.firstChild)) return; retKey = key; retBox.replaceChildren();
    if (key) actionButton(retBox, 'Return to the streets of ' + view.place.name, async () => { await returnToStreets(); });
  }
  // Step into one of the town's buildings, or back out: client-side, no route is called that could cost time.
  const enterBuilding = b => { inside = {id: b.id, kind: b.kind, name: b.name}; selected = null; lastSig = null; return load(); };
  const leaveBuilding = () => { returnTo = inside?.id ?? null; inside = null; insideView = null; selected = null; lastSig = null; return load(); };

  // --- DOM: header, accessible list, selection panel, equipment ---------------------------------
  const whereLine = () => { const at = view.viewer.whereabouts, name = at?.state === 'here' ? at.place?.name ?? at.region?.name : null; return 'You are not here. ' + (name ? 'You are in ' + name + '. ' : ''); };
  function renderHead() {
    const r = view.region, v = view.viewer;
    head.replaceChildren(el('h3', {textContent: view.place.name + (venue ? ' \u00b7 ' + venue.name : insideView ? ' \u00b7 ' + insideView.building.name : '')})); if (!insideView) cinematicHeader(head, view, venue); // inside, the backdrop is the scene itself: keep it above the fold
    const remote = view.access === 'remote';
    // #21: one explicit state. While travelling you are nowhere in a town: no "visited today" / "you are here".
    const jr = ex?.journey, travelling = !!(jr || v.marching);
    root.classList.toggle('ioTownTravelling', travelling); root.classList.toggle('ioTownAbsent', !v.present && !travelling);
    if (!travelling) head.append(el('p', {className: 'ioTownStatus ioTownStatus-' + (view.access ?? 'observed'), textContent: view.status ?? (v.present ? 'Currently present' : 'Viewing from afar')}));
    // compact context: kind of place and realm, then who is here. Named people are the notable inhabitants the world
    // simulates (settlement-view.js); the region's population is a separate, larger number (region.population).
    const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
    const who = remote ? null : [v.present || view.presentCount ? plural(view.presentCount, 'notable person', 'notable people') + ' here now' : null, view.residents ? plural(view.residents, 'notable resident', 'notable residents') : null, r.population ? 'about ' + Number(r.population).toLocaleString() + ' people in ' + r.name : null].filter(Boolean).join(', ');
    if (!insideView) head.append(el('p', {className: 'ioNote ioTownContext', textContent: (remote ? [view.place.type, r.name + (r.ruler ? ', ruled by ' + r.ruler : ''), view.public?.terrain, r.season]
      : [view.place.type, r.name + (r.ruler ? ', ruled by ' + r.ruler : ''), r.season, r.weather, r.war ? 'at war' : null, travelling ? null : who, ex?.encounter ? 'a traveller has stopped you on the road' : talk && talk.placeId === view.place.id ? 'speaking with a traveller met on the road' : null]).filter(Boolean).join(' \u00b7 ')}));
    if (view.life && v.present && !insideView) { // the hour of the game day (one day per real hour) and what the town is doing
      const here = view.people.filter(p => p.present && p.schedule), out = here.filter(p => !p.schedule.indoors).length;
      head.append(el('p', {className: 'ioTownLife', textContent: view.life.label + (view.life.holyDay ? ', a holy day' : '') + ' \u00b7 ' + out + ' about the streets, ' + (here.length - out) + ' indoors at work, at prayer or at home'}));
    }
    const j = ex?.journey;
    if (j) {
      head.append(travelCard(j, ex?.journeyView ?? view.journeyView ?? null));
    } else if (v.marching) {
      head.append(el('p', {className: 'ioTownAway', textContent: 'Your army is on the march. Halt it to make camp where the column stands; you can then walk the streets and enter buildings while it holds camp.'}));
      actionButton(head, 'Halt the march and make camp', async () => { await api('/army', {action: 'cancel'}); try { await api('/army', {action: 'encamp'}); } catch (e) { flash('The march is halted. The army could not make camp here: ' + e.message, true); } });
    } else if (!v.present) {
      const t = view.travel, days = n => n + (n === 1 ? ' day' : ' days');
      head.append(el('p', {className: 'ioTownAway', textContent: whereLine() + (remote ? 'You see what is publicly known of ' + view.place.name + ' and what you saw yourself. Travel here to meet its people and use its buildings.' : 'Travel here to meet people and use its buildings.')}));
      // #21: the walkable scene is for where you stand; from afar it is a look, on request
      const peek = el('button', {type: 'button', className: 'ioTownPeekBtn', textContent: root.classList.contains('ioTownPeek') ? 'Hide the view of ' + view.place.name : 'Look at ' + view.place.name + ' from afar'});
      peek.setAttribute('aria-expanded', String(root.classList.contains('ioTownPeek')));
      peek.onclick = () => { const on = root.classList.toggle('ioTownPeek'); peek.textContent = on ? 'Hide the view of ' + view.place.name : 'Look at ' + view.place.name + ' from afar'; peek.setAttribute('aria-expanded', String(on)); window.dispatchEvent(new Event('resize')); };
      head.append(peek);
      if (t?.reachable && t.direct) { const b = el('button', {type: 'button', className: 'ioTownAct', textContent: 'Travel to ' + view.place.name + ' (about ' + days(t.days) + ', ' + t.food + ' food' + (t.toll ? ', ' + t.toll + ' gold toll' : '') + (t.weatherSlowed ? ', slowed by weather' : '') + ') …'}); b.onclick = () => import('/travel-ui.js?v=9').then(m => m.confirmTravel({to: view.place.id, name: view.place.name, api, done: async () => { await load(); ctx.onChanged?.(); }})); head.append(b); }
      else if (t?.reachable) head.append(el('p', {className: 'ioNote', textContent: 'About ' + days(t.days) + ' away over ' + t.hops + ' borders. The road leads through ' + t.via + ' first.'}));
      else if (t?.reason) head.append(el('p', {className: 'ioNote', textContent: t.reason}));
    }
    if (!travelling && v.present && !insideView && ex?.party?.officers.length) head.append(partyCard(ex.party));
    if (v.present && !travelling && !insideView) { const spot = el('div'); head.append(spot); Promise.all([import('./player-party-ui.js?v=3'), api('/player-party')]).then(([m, p]) => { const card = m.peopleCard(p, {api}); if (card) spot.replaceWith(card); else spot.remove(); }).catch(() => spot.remove()); }
    if (ex?.lodging?.briefing) head.append(briefingCard(ex.lodging.briefing));
    if ((travelling || v.present && !insideView) && ex?.lodging && (ex.lodging.stay || ex.lodging.options.length)) head.append(lodgingCard(ex.lodging));
    if (!insideView && view.stewardship?.length) head.append(stewardshipCard(view.stewardship));
    if (!travelling && !insideView && view.castle && (view.castle.household.length || view.castle.canManage)) head.append(castleCard(view.castle));
    if ((travelling || v.present && !insideView) && ex?.retinue && (ex.retinue.people.length || ex.retinue.away.length || ex.retinue.reports.length)) head.append(retinueCard(ex.retinue, ex, travelling));
    const enc = ex?.encounter;
    if (enc?.road) { // lane #12: stopped on the road mid-journey; the server lists the choices
      // once a bout has begun the card holds only the bout and the way on; before that the offer follows the other choices
      const bout = ex.bout, begun = bout && bout.status !== 'offer', onward = {choice: 'continue', available: true, label: bout?.status === 'resolved' ? 'Part as friends and resume your journey' : 'Break off and resume your journey'};
      const shown = begun && !enc.hostile ? {...enc, choices: [onward]} : enc;
      const card = roadStopCard(document, shown, {send: async body => { try { const r = await api('/road-encounter', body), x = r?.result ?? {}; if (x.dialogue?.length) talk = {placeId: x.place ?? enc.place, placeName: x.placeName ?? enc.placeName ?? null, contact: x.contact ?? enc.contact, age: x.age ?? null, name: x.name ?? enc.name, kind: x.kind ?? enc.kind, road: true, lines: x.dialogue}; lastSig = null; await load(); ctx.onChanged?.(); } catch (e) { flash(e.message, true); } }});
      if (card && bout) { const ring = el('div'); boutControls(ring, bout, enc); if (begun) card.lastChild.before(ring); else card.append(ring); }
      if (card) head.append(card);
      if (talk) head.append(conversationCard());
    } else if (enc) { // the simulation stops you on arrival; nothing else moves until you answer
      const box = el('div', {className: 'ioTownEncounter ioCard'}, el('h4', {textContent: 'On the road: ' + enc.name}), el('p', {textContent: 'A ' + enc.kind + ', ' + enc.name + ', stops you. Listening sharpens your insight a little and they will remember meeting you; moving on costs nothing. You cannot travel further until you answer.'}));
      // Listening opens the conversation here, in this settlement, with the speaker named (task #5: it used to
      // re-render the whole page and drop the player elsewhere with nothing said).
      const listen = el('button', {type: 'button', className: 'ioTownAct', textContent: 'Listen to ' + enc.name});
      listen.onclick = async () => {
        listen.disabled = true; listen.setAttribute('aria-busy', 'true'); moveOn.disabled = true;
        try {
          const r = await api('/road-encounter', {choice: 'listen'}), x = r?.result ?? {};
          // the encounter belongs to the place you arrived at (the server's record), not to whichever settlement is on screen
          talk = {placeId: x.place ?? enc.place ?? view.place.id, placeName: x.placeName ?? (view.place.id === (x.place ?? enc.place) ? view.place.name : null), contact: x.contact ?? enc.contact, age: x.age ?? null, name: x.name ?? enc.name, kind: x.kind ?? enc.kind, lines: x.dialogue?.length ? x.dialogue : ['You stop and listen to ' + (x.name ?? enc.name) + '.']};
          lastSig = null; await load(); ctx.onChanged?.();
        } catch (e) { flash(e.message, true); listen.disabled = moveOn.disabled = false; listen.removeAttribute('aria-busy'); }
      };
      box.append(listen);
      if (ex.bout) boutControls(box, ex.bout, enc);
      const moveOn = actionButton(box, ex.bout?.status === 'resolved' ? 'Part as friends and continue your journey' : 'Excuse yourself and move on', () => api('/road-encounter', {choice: 'continue'}));
      head.append(box);
    } else if (talk) head.append(conversationCard());
    const hosp = view.hospitality;
    if (v.present && !venue && !inside && hosp) { // where to eat and sleep, always findable
      const row = el('p', {className: 'ioTownHosp'});
      if (hosp.tavern) { row.append('Tavern: '); const b = el('button', {type: 'button', className: 'ioTownAct', textContent: 'Go into ' + hosp.tavern.name}); b.onclick = async () => { try { await api('/personal-travel', {destination: hosp.tavern.id}); await load(); ctx.onChanged?.(); } catch (e) { flash(e.message, true); } }; row.append(b); }
      else row.append((hosp.guestHouse ? 'No tavern here: the community’s guest house feeds and shelters travellers.' : 'No tavern here.') + (hosp.nearestTavern ? ' Nearest tavern: ' + hosp.nearestTavern.name + ' in ' + hosp.nearestTavern.town + ' (about ' + hosp.nearestTavern.days + (hosp.nearestTavern.days === 1 ? ' day' : ' days') + ' on foot).' : ''));
      head.append(row);
    }
    const gear = el('button', {type: 'button', className: 'ioTownGearBtn', textContent: 'Equipment'}); gear.setAttribute('aria-expanded', 'false');
    gear.onclick = () => { const open = gear.getAttribute('aria-expanded') !== 'true'; gear.setAttribute('aria-expanded', String(open)); open ? renderGear() : root.querySelector('.ioGear')?.remove(); };
    if (insideView) { const bar = root.querySelector('.ioTownBar') ?? el('div', {className: 'ioTownBar'}); bar.replaceChildren(gear); stage.after(bar); } // controls below the scene
    else { root.querySelector('.ioTownBar')?.remove(); head.append(gear); }
  }
  function renderList() {
    list.replaceChildren();
    const items = insideView ? insideView.occupants.map(o => ({kind: 'patron', id: o.id, label: o.name + ' \u2014 ' + o.activity, ref: o}))
      : venue ? patronsHere().map(c => ({kind: 'patron', id: c.id, label: c.name + (c.schedule ? ' \u2014 ' + c.schedule.activity : ' (inside)'), ref: c}))
      : [...map.buildings.filter(b => b.interactive).map(b => ({kind: 'building', id: b.id, label: b.name, ref: b})),
        ...view.people.map(p => ({kind: 'person', id: p.id, label: p.name + (p.occupation ? ', ' + (p.schedule?.role ?? p.occupation).replace(/^./, c => c.toLowerCase()) : '') + (p.present ? ' \u2014 ' + (p.schedule ? p.schedule.activity : 'here now') : ' \u2014 away'), ref: p})),
        ...(view.access === 'remote' ? (view.public?.figures ?? []).map(f => ({kind: 'figure', id: f.id, label: f.name + ' \u2014 ' + f.role, ref: f})) : [])];
    if (venue || insideView) items.push({kind: 'exit', id: 'exit', label: 'Leave ' + (venue?.name ?? insideView.building.name), ref: {id: 'exit'}});
    if (!items.length) list.append(el('p', {textContent: 'No public buildings or people to show here yet.'}));
    // A directory: buildings with what they offer, then people here, then people away. Selecting walks you there.
    const SERVICE = view.place.type === 'religious' ? {chapel: 'services and rites', hall: 'the community', library: 'study', stable: 'meals and beds'} : {tavern: 'meals, beds, company', library: 'study', market: 'trade', hall: 'fealty and petitions', keep: 'the lord\u2019s court', chapel: 'faith'};
    const group = title => list.append(el('h5', {className: 'ioTownDirHead', textContent: title}));
    let last = null;
    for (const it of items) {
      const g = it.kind === 'building' ? 'Buildings and services' : it.kind === 'person' ? (it.ref.present ? 'People here' : 'Away from home') : it.kind === 'figure' ? 'Notable people' : it.kind === 'patron' ? 'Inside' : null;
      if (g && g !== last) { group(g); last = g; }
      const svc = it.kind === 'building' ? SERVICE[it.ref.kind] : null;
      const b = el('button', {type: 'button', textContent: it.label + (svc ? ' \u2014 ' + svc : '')}); b.dataset.id = it.id; b.dataset.kind = it.kind === 'building' ? it.ref.kind : it.kind; b.onclick = () => select(it.kind, it.ref, true); list.append(b);
    }
  }
  // Public knowledge: what anyone could know about this place, plus what you yourself saw when last here.
  function renderPublic() {
    const k = view.public; if (!k) return;
    panel.replaceChildren(el('h4', {textContent: view.place.name + ', ' + k.kingdom}));
    panel.append(el('p', {textContent: [k.culture && k.culture !== k.kingdom ? k.culture + ' culture' : null, k.climate ? k.climate + ' climate' : null, k.terrain ? k.terrain + ' country' : null, k.ruler ? 'ruled by ' + k.ruler : null].filter(Boolean).join(' \u00b7 ')}));
    if (k.specialisations?.length) panel.append(el('p', {textContent: 'Known for: ' + k.specialisations.join(', ') + '.'}));
    if (k.landmarks?.length) panel.append(el('p', {textContent: 'Landmarks: ' + k.landmarks.map(l => l.name).join(', ') + '.'}));
    if (k.figures?.length) panel.append(el('p', {textContent: 'Prominent figures: ' + k.figures.map(f => f.name + ' (' + f.role + ')').join('; ') + '.'}));
    for (const h of k.history ?? []) panel.append(el('p', {className: 'ioNote', textContent: 'Day ' + h.day + ': ' + h.text}));
    const lv = view.lastVisit;
    if (lv && view.access === 'remote') panel.append(el('p', {className: 'ioTownLastKnown', textContent: 'Last known, from your visit ' + (lv.daysAgo ? lv.daysAgo + (lv.daysAgo === 1 ? ' day' : ' days') + ' ago' : 'today') + ': ' + [lv.prosperity, lv.season, lv.weather, lv.residents != null ? lv.residents + ' named residents' : null].filter(Boolean).join(', ') + '. It may have changed since.'}));
    else if (view.access === 'remote') panel.append(el('p', {className: 'ioNote', textContent: 'You have not been here, so you know only what is public. Its current mood, markets and people are unknown from afar.'}));
    if (view.access === 'remote') panel.append(el('p', {className: 'ioNote', textContent: 'Letters and correspondence are not part of the realm yet.'}));
    for (const a of view.remoteActions ?? []) panel.append(nav(a.label, a.page));
  }
  // A monastery: its church, cloister, scriptorium and guest house offer worship, company, study and hospitality.
  function religiousPanel(b, note, v) {
    const here = v.present && !venue, people = view.people.filter(p => p.present), clergy = people.filter(p => /priest|monk|nun|clergy|scribe|scholar|healer/.test((p.professions ?? []).join(' ')));
    const meet = list => { if (!list.length) return; panel.append(el('p', {className: 'ioNote', textContent: 'Here now:'})); for (const p of list.slice(0, 8)) panel.append(el('button', {type: 'button', className: 'ioTownAct', textContent: p.name + ((p.professions ?? []).length ? ' — ' + p.professions.join(', ').replaceAll('_', ' ') : ''), onclick: () => select('person', p, true)})); };
    const nav = (label, page) => el('button', {type: 'button', textContent: label, onclick: () => ctx.navigate?.(page)});
    const hosp = view.hospitality;
    if (b.kind === 'hall') {
      note.textContent = 'The cloister of ' + view.place.name + ': a covered walk around the garth, the chapter house and the workrooms of the community. Visitors may walk here and speak with those at work or at rest.';
      meet(clergy.length ? clergy : people);
      panel.append(nav('Faith, vows and rites', 'Beliefs'), nav('Scholarship and patronage', 'Guilds & contracts'));
    } else if (b.kind === 'chapel') {
      note.textContent = 'The abbey church. Services are open to all; rites, vows and pilgrimages are arranged with the community.';
      meet(clergy);
      panel.append(nav('Attend to your faith', 'Beliefs'));
    } else if (b.kind === 'library') {
      note.textContent = 'The scriptorium: books copied and kept by the community. A visitor may read here for a small offering (2 gold), once a day.';
      if (here) actionButton(panel, 'Study in the scriptorium (2 gold)', () => api('/venue', {action: 'research'}));
    } else {
      note.textContent = 'The guest house: the community feeds and shelters travellers and pilgrims for an offering.' + (hosp?.nearestTavern ? ' The nearest tavern is ' + hosp.nearestTavern.name + ' in ' + hosp.nearestTavern.town + ', about ' + hosp.nearestTavern.days + (hosp.nearestTavern.days === 1 ? ' day' : ' days') + ' away.' : '');
      if (here) { actionButton(panel, 'Take a meal (2 gold offering)', () => api('/venue', {action: 'meal'})); actionButton(panel, 'Take a bed for the night (3 gold offering)', () => api('/venue', {action: 'lodging'})); }
      if (hosp?.nearestTavern) panel.append(el('button', {type: 'button', className: 'ioTownAct', textContent: 'Travel to ' + hosp.nearestTavern.town + ' …', onclick: () => import('/travel-ui.js?v=9').then(m => m.confirmTravel({to: hosp.nearestTavern.townId, name: hosp.nearestTavern.town, api, done: async () => { await load(); ctx.onChanged?.(); }}))}));
    }
    if (!here && !v.present) panel.append(el('p', {className: 'ioNote', textContent: 'Travel here to use the community’s hospitality.'}));
  }
  // Talking: the avatar walks over, the other person stops, and what they say is shown here. A refusal is
  // explained (wariness, travel, consent), never silent.
  function speakButton(parent, p) {
    const why = talkBlocked(p);
    if (why) { disabledAction(parent, 'Speak with ' + shortName(p.name), why); return; }
    const b = el('button', {type: 'button', className: 'ioTownAct', textContent: 'Speak with ' + shortName(p.name), title: p.talk?.reason ?? ''});
    const out = el('div', {className: 'ioTownTalk', role: 'log', 'aria-live': 'polite'});
    b.onclick = async () => {
      b.disabled = true; out.replaceChildren(el('p', {className: 'ioNote', textContent: 'You approach ' + p.name + '…'}));
      scene()?.events.emit('io-approach', p.id);
      try { const r = await api('/tavern-conversation', {other: p.id}); out.replaceChildren(...(r.result?.access?.reason ? [el('p', {className: 'ioNote', textContent: r.result.access.reason})] : []), ...(r.result?.dialogue ?? [p.name + ' nods to you.']).map(t => el('p', {textContent: t})));
        // the persistent outcome: their memory of you (social-memory.js) and your journal entry (action-journal.js)
        try { const v2 = await api('/settlement?place=' + encodeURIComponent(view.place.id)), q = v2.people.find(x => x.id === p.id); if (q) { const k = q.acquaintance; out.append(el('p', {className: 'ioTownOutcome', textContent: p.name + ' will remember this. ' + regard(q.trust) + (k ? ' You have now spoken ' + (k.meetings === 1 ? 'once' : k.meetings + ' times') + '.' : '') + ' Recorded in your journal: Conversation with ' + p.name + ', day ' + v2.day + '.'})); } } catch {}
        shareChoices(out, p, r.result?.share ?? []);
        ctx.onChanged?.(); }
      catch (e) { out.replaceChildren(el('p', {className: 'ioTownAway', textContent: e.message})); }
      b.disabled = false;
    };
    parent.append(b, out);
  }
  // Canon D (conversation-bonds.js): after talking, share something true of your life, chosen from what the
  // server lists (no free text); they may tell you something of theirs, and how you answer matters.
  const BOND_WORD = {affection: ['distant', 'friendly', 'fond'], respect: ['unimpressed', 'respectful', 'admiring']};
  const bondWord = (k, n) => BOND_WORD[k][n >= 50 ? 2 : n >= 30 ? 1 : 0];
  function shareChoices(out, p, options) {
    if (!options.length) return;
    const box = el('div', {className: 'ioTownShare'}), log = el('div', {role: 'log', 'aria-live': 'polite'});
    box.append(el('p', {className: 'ioNote', textContent: 'Share something of your life with ' + shortName(p.name) + ':'}));
    const say = (lines, cls) => log.append(...lines.map(t => el('p', cls ? {className: cls, textContent: t} : {textContent: t})));
    const bondNote = k => k ? el('p', {className: 'ioTownOutcome', textContent: shortName(p.name) + ' seems ' + bondWord('affection', k.affection) + ' and ' + bondWord('respect', k.respect) + ' towards you.'}) : null;
    for (const o of options) box.append(el('button', {type: 'button', className: 'ioTownAct', textContent: o.label, onclick: async ev => {
      ev.currentTarget.disabled = true;
      try { const r = (await api('/conversation-share', {other: p.id, intent: o.intent, about: o.about})).result ?? {};
        say(r.lines ?? []); const n = bondNote(r.bond); if (n) log.append(n);
        if (r.reciprocal) { const row = el('div', {className: 'ioTownShare'});
          for (const c of r.reciprocal.responses) row.append(el('button', {type: 'button', className: 'ioTownAct', textContent: c.label, onclick: async () => {
            row.querySelectorAll('button').forEach(x => { x.disabled = true; });
            try { const q = (await api('/conversation-respond', {other: p.id, response: c.response})).result ?? {}; say(q.lines ?? [], q.status === 'hurt' ? 'ioTownAway' : null); const m = bondNote(q.bond); if (m) log.append(m); ctx.onChanged?.(); }
            catch (e) { say([e.message], 'ioTownAway'); } }}));
          log.append(row); }
        ctx.onChanged?.(); }
      catch (e) { say([e.message], 'ioTownAway'); }
    }}));
    out.append(box, log);
  }
  function regardWord(t) { return t >= 75 ? 'devoted' : t >= 60 ? 'warm' : t >= 45 ? 'cordial' : t >= 25 ? 'reserved' : 'wary'; }
  function regard(t) { if (t == null) return ''; const w = regardWord(t); return {devoted: 'They hold you in deep regard.', warm: 'They are warm towards you.', cordial: 'They are cordial with you.', reserved: 'They are reserved with you.', wary: 'They are wary of you.'}[w]; }
  // #21 + #23: the travelling state, read from the server's journey view model (travel-view.js journeyView:
  // from/to/near/via names, heading, day N of M, arrival, reroute and turn-back offers with their own words). The raw
  // journey record is only a fallback for an older server; its route ids are road-network nodes and never shown.
  // where each road activity is done (nav-shell page names); the journey's own choices are on this card
  const ROAD_PAGES = {letters: 'People of the realm', household: 'Family', governance: 'Governance', reading: 'Guilds & contracts', equipment: 'Health & gear'};
  // Who comes along (travel-party.js): each sworn officer is asked, or left behind, by name. The server decides who can.
  function partyCard(party) {
    const box = el('details', {className: 'ioTownParty ioCard'}), n = party.present.length; box.open = root.dataset.ioPartyOpen === '1';
    box.ontoggle = () => { root.dataset.ioPartyOpen = box.open ? '1' : ''; };
    const head = el('summary', {textContent: 'Who travels with you: ' + (n ? party.present.map(x => x.name).join(', ') : 'nobody')}); head.style.cssText = 'min-height:44px;display:flex;align-items:center;cursor:pointer'; box.append(head);
    box.style.scrollMarginTop = '8rem'; box.append(el('p', {className: 'ioNote', textContent: 'Ask up to ' + party.max + ' sworn officers or hired companions to ride out with you. They eat from your stores on the road. Everyone else stays where they are and keeps their duties.'}));
    for (const o of party.officers) {
      const row = el('div', {className: 'ioTripOffer'}); box.append(row);
      const b = actionButton(row, o.assigned ? o.name + ' comes with you: ask to stay behind' : 'Ask ' + o.name + ' to come', () => api('/army', {action: 'companion', officer: o.id, join: !o.assigned}));
      b.dataset.ioKey = 'companion:' + o.id;
      const why = o.why ?? (!o.assigned && party.officers.filter(x => x.assigned).length >= party.max ? 'You have already asked ' + party.max : null);
      if (why) { row.append(el('p', {className: 'ioWhy', textContent: (o.assigned ? 'Asked, but will stay behind for now. ' : '') + why + '.'})); if (!o.assigned) { b.disabled = true; b.dataset.ioLocked = '1'; b.setAttribute('aria-disabled', 'true'); } }
    }
    return box;
  }
  // What happened while the player was away (lodging.js briefing): only recorded events.
  function briefingCard(b) {
    const box = el('div', {className: 'ioBriefingAway ioCard', role: 'region', ariaLabel: 'While you were away'}), sign = n => (n > 0 ? '+' : '') + Math.round(n);
    box.append(el('h4', {textContent: 'While you were away: day ' + b.fromDay + ' to day ' + b.toDay}), el('p', {className: 'ioNote', textContent: 'Gold ' + sign(b.change.gold) + ', food ' + sign(b.change.food) + ', health ' + sign(b.change.health) + '.'}));
    if (b.lines.length) { const ul = el('ul'); for (const l of b.lines) ul.append(el('li', {textContent: 'Day ' + l.day + ': ' + l.text})); box.append(ul); } else box.append(el('p', {className: 'ioNote', textContent: 'Nothing else of note happened to you or your people.'}));
    actionButton(box, 'Put this account away', () => api('/lodging', {action: 'read'})); return box;
  }
  // Retire for the night (lodging.js). The server lists only beds that are really open here, with their price and rest.
  let lodgingPick = {nights: 1, free: new Set()};
  function lodgingCard(L) {
    const box = el('details', {className: 'ioLodging ioCard'}), send = b => () => api('/lodging', b), P = lodgingPick, night = n => n + (n === 1 ? ' night' : ' nights');
    box.open = root.dataset.ioLodgingOpen === '1'; box.ontoggle = () => { root.dataset.ioLodgingOpen = box.open ? '1' : ''; }; box.style.scrollMarginTop = '8rem';
    const head = el('summary', {textContent: L.stay ? 'Resting: ' + L.stay.label : 'Retire for the night'}); head.style.cssText = 'min-height:44px;display:flex;align-items:center;cursor:pointer'; box.append(head);
    const line = t => box.append(el('p', {className: 'ioNote', textContent: t}));
    if (L.stay) { line('Slept ' + night(L.stay.slept) + ' of ' + L.stay.nights + '.' + (L.stay.price ? ' ' + L.stay.price + ' gold a night for each sleeper, paid as each night passes.' : '')); line(L.safety); actionButton(box, 'Rise and take up your day', send({action: 'rise'})); return box; }
    line(L.safety);
    const l = el('label', {textContent: 'Stay for up to '}), s = el('select'); s.style.minHeight = '44px'; for (let n = 1; n <= L.maxNights; n++) s.append(el('option', {value: String(n), textContent: night(n)})); s.value = String(P.nights); s.onchange = () => { P.nights = Number(s.value); }; l.append(s); box.append(l);
    if (L.companions.length) { line('Your companions sleep where you do. You may also give them leave to look for a mission here while you rest; they decide for themselves:');
      for (const c of L.companions) { const w = el('label'), i = el('input', {type: 'checkbox', checked: P.free.has(c.id)}); w.style.cssText = 'display:flex;gap:.5rem;align-items:center;min-height:44px'; i.onchange = () => { i.checked ? P.free.add(c.id) : P.free.delete(c.id); }; w.append(i, c.name); box.append(w); } }
    for (const o of L.options) { const row = el('div', {className: 'ioTripOffer'}); box.append(row);
      const b = actionButton(row, 'Retire: ' + o.label, () => api('/lodging', {action: 'retire', lodging: o.key, nights: P.nights, free: L.companions.map(c => c.id).filter(x => P.free.has(x))}));
      row.append(el('p', {className: 'ioNote', textContent: (o.price ? o.price + ' gold a night each' : o.food ? o.food + ' food a night each' : 'Free') + '. Health +' + o.health + ' a night' + (o.trade ? ', and practice as a ' + o.trade : '') + '.' + (o.note ? ' ' + o.note + '.' : '')}));
      if (o.why) { b.disabled = true; b.dataset.ioLocked = '1'; b.setAttribute('aria-disabled', 'true'); row.append(el('p', {className: 'ioWhy', textContent: o.why + '.'})); }
      if (o.mayAsk) actionButton(row, 'Ask for hospitality', send({action: 'ask'})); }
    if (L.mayInvite) { const g = view.people.filter(p => p.id !== ctx.state?.actor?.id && (p.age ?? 0) >= 18); if (g.length) { const w = el('label', {textContent: 'Offer a guest a bed here for a week: '}), q = el('select'); q.style.cssText = 'min-height:44px;max-width:100%'; for (const p of g) q.append(el('option', {value: p.id, textContent: p.name})); w.append(q); box.append(w); actionButton(box, 'Invite this guest', () => api('/lodging', {action: 'invite', guest: q.value})); } }
    return box;
  }
  // The kingdom's people and work, for its ruler and appointed stewards (population.js, public-works.js). Read only.
  function stewardshipCard(list) {
    const box = el('details', {className: 'ioStewardship ioCard'}), n = x => Math.round(x).toLocaleString('en-GB'), sign = x => (x > 0 ? '+' : '') + n(x), plural = (x, one, many) => n(x) + ' ' + (x === 1 ? one : many);
    box.open = root.dataset.ioStewardOpen === '1'; box.ontoggle = () => { root.dataset.ioStewardOpen = box.open ? '1' : ''; }; box.style.scrollMarginTop = '8rem';
    const head = el('summary', {textContent: 'People and work of ' + list.map(s => s.name).join(', ')}); head.style.cssText = 'min-height:44px;display:flex;align-items:center;cursor:pointer'; box.append(head);
    for (const s of list) { const R = s.report; box.append(el('h4', {textContent: s.name + (R ? ': ' + R.state : '')}));
      if (!R) { box.append(el('p', {className: 'ioNote', textContent: 'No report has reached you yet. Go there, or appoint a steward to write to you.'})); continue; }
      if (!s.live) box.append(el('p', {className: 'ioNote', textContent: 'As last reported on day ' + R.day + '.'}));
      const dl = el('dl', {className: 'ioBriefGrid'}), row = (k, v) => v && dl.append(el('div', {}, el('dt', {textContent: k}), el('dd', {textContent: v}))), p = R.people, W = R.workforce;
      row('People', n(p.counted) + ' in ' + n(p.households) + ' households: ' + n(p.children) + ' children, ' + n(p.adults) + ' adults, ' + n(p.elders) + ' old');
      if (R.month) row('Last month', plural(R.month.births, 'birth', 'births') + ', ' + plural(R.month.deaths, 'death', 'deaths') + ', ' + n(R.month.arrived) + ' came, ' + n(R.month.left) + ' left' + (R.month.fallen ? ', ' + n(R.month.fallen) + ' fell in war' : ''));
      if (R.year?.change != null) row('Past year', sign(R.year.change) + ' people');
      if (W) { row('At work', n(W.ordinary) + ' in fields, woods and workshops, ' + n(W.builders) + ' building' + (R.disturbed ? '. War or revolt keeps many from it' : ''));
        row('Under arms', (W.soldiers ? n(W.soldiers) : 'Nobody') + '. ' + n(W.recruitable) + ' more could be raised; each 100 taken costs about ' + n(R.recruitCost) + ' food a day'); }
      row('Food', n(R.food.days) + ' days in store' + (R.output ? '. Harvest ' + n(R.output.food) + ' a day, eaten ' + n(R.output.eaten) : '') + (R.food.secure ? '' : '. Not secure'));
      if (R.housing) row('Homes', 'Room for ' + n(R.housing.room) + (R.housing.free >= 0 ? ', ' + n(R.housing.free) + ' free' : ', ' + n(-R.housing.free) + ' too few'));
      if (R.works) row('Building', plural(R.works.homes, 'place', 'places') + ' in new homes last month; roads ' + R.works.roads + ' (' + n(R.infrastructure) + ' of 100)' + (R.works.why ? '. Held back by ' + R.works.why : ''));
      if (R.week) row('Common purse', n(R.purse) + ' gold. Last week ' + n(R.week.taxed) + ' paid in tax at ' + R.tax + '%');
      if (s.largest.length) row('Largest', s.largest.map(x => x.name + ' ' + n(x.population)).join(', '));
      if (s.growing.length) row('Growing', s.growing.map(x => x.name + ' ' + sign(x.change)).join(', ')); if (s.shrinking.length) row('Shrinking', s.shrinking.map(x => x.name + ' ' + sign(x.change)).join(', '));
      box.append(dl); }
    return box;
  }
  // The household that runs this castle (castles.js): who they are, a word with them, and orders if this land answers to you.
  let castleWord = null;
  function castleCard(C) {
    const box = el('details', {className: 'ioCastle ioCard'}), line = (t, c = 'ioNote') => box.append(el('p', {className: c, textContent: t})), send = b => () => api('/castle', {place: C.place, ...b});
    box.open = root.dataset.ioCastleOpen === '1'; box.ontoggle = () => { root.dataset.ioCastleOpen = box.open ? '1' : ''; }; box.style.scrollMarginTop = '8rem';
    const head = el('summary', {textContent: 'The household of ' + C.name}); head.style.cssText = 'min-height:44px;display:flex;align-items:center;cursor:pointer'; box.append(head);
    if (C.accountableTo) line(C.residentLord ? C.residentLord.name + ' lives here and is lord of this castle.' : 'No lord lives here. The household answers to ' + C.accountableTo.name + '.');
    if (C.stores != null) line('Stores ' + C.stores + ' of ' + C.storesFull + '. Repair ' + C.condition + ' of 100.' + (C.guests ? ' ' + C.guests + '.' : ''));
    if (castleWord?.place === C.place) { const q = el('div', {className: 'ioCastleWord', role: 'status'}, el('strong', {textContent: castleWord.speaker.name + ', ' + castleWord.speaker.role.toLowerCase()})); for (const t of castleWord.lines) q.append(el('p', {textContent: '\u201c' + t + '\u201d'})); box.append(q); }
    for (const p of C.household) { const row = el('div', {className: 'ioTripOffer'}); box.append(row);
      row.append(el('strong', {textContent: p.title + ': ' + p.name}), el('p', {className: 'ioNote', textContent: (p.arrives ? 'On the way, expected about day ' + p.arrives : p.present ? 'Here now' : 'Away from the castle') + '. In post since day ' + p.since + '.' + (p.kin.length ? ' Family of ' + p.kin.map(k => k.name).join(' and ') + '.' : '') + (p.wage ? ' ' + p.wage + ' gold a week, loyalty ' + p.loyalty + '.' : '')}));
      if (C.canSpeak && p.present) actionButton(row, 'Speak with ' + p.name, async () => { const r = await api('/castle', {place: C.place, action: 'speak', role: p.role}); castleWord = {place: C.place, ...(r?.result ?? r)}; lastSig = null; });
      if (C.canManage) actionButton(row, 'Dismiss ' + p.name, send({action: 'dismiss', role: p.role})); }
    for (const v of C.vacant ?? []) { const row = el('div', {className: 'ioTripOffer'}); box.append(row); row.append(el('strong', {textContent: v.title + ': vacant (' + v.wage + ' gold a week)'}));
      if (!v.candidates.length) { row.append(el('p', {className: 'ioNote', textContent: 'Nobody in the kingdom is free to serve.'})); continue; }
      const w = el('label', {textContent: 'Choose: '}), s = el('select'); s.style.cssText = 'min-height:44px;max-width:100%'; for (const c of v.candidates) s.append(el('option', {value: c.id, textContent: c.name + (c.promotion ? ' (promotion)' : '')})); w.append(s); row.append(w);
      actionButton(row, 'Appoint ' + v.title.toLowerCase(), () => api('/castle', {place: C.place, action: 'appoint', role: v.role, person: s.value})); }
    const guards = C.guards ?? []; line('Guard: ' + guards.length + ' of ' + C.guardMost + (guards.length ? ' (' + guards.map(g => g.name + (g.arrives ? ', on the way' : '')).join('; ') + ')' : '') + '. Guards patrol the roads and help hold the land.', 'ioGuard');
    if (C.canManage) for (const g of guards) actionButton(box, 'Discharge ' + g.name, send({action: 'discharge', person: g.id}));
    if (C.canManage && C.recruits?.length) { const row = el('div', {className: 'ioTripOffer'}); box.append(row); const l = el('label', {textContent: 'Recruit (' + C.guardWage + ' gold a week): '}), s = el('select'); s.style.cssText = 'min-height:44px;max-width:100%'; for (const c of C.recruits) s.append(el('option', {value: c.id, textContent: c.name})); l.append(s); row.append(l);
      actionButton(row, 'Enlist guard', () => api('/castle', {place: C.place, action: 'enlist', person: s.value})); }
    for (const b of box.querySelectorAll('button')) b.style.minHeight = '44px';
    if (C.history?.length) { const ul = el('ul'); for (const h of C.history) ul.append(el('li', {textContent: 'Day ' + h.day + ': ' + (h.name ?? 'Someone') + ', ' + (h.title ?? '').toLowerCase() + ', ' + h.event + '.'})); box.append(ul); }
    return box;
  }
  // Missions and orders for your people (retinue.js). The server decides who can go, who agrees and what is paid.
  let retinuePick = {mission: '', people: new Set(), leader: '', place: ''};
  function retinueCard(r, ex, onRoad) {
    const box = el('details', {className: 'ioRetinue ioCard'}), send = (what, b) => () => api('/army', {action: 'retinue', do: what, ...b}), P = retinuePick, days = n => n + (n === 1 ? ' day' : ' days');
    box.open = root.dataset.ioRetinueOpen === '1'; box.ontoggle = () => { root.dataset.ioRetinueOpen = box.open ? '1' : ''; }; box.style.scrollMarginTop = '8rem';
    const head = el('summary', {textContent: 'Missions and orders for your people' + (r.away.length ? ' (' + r.away.length + ' away)' : '')}); head.style.cssText = 'min-height:44px;display:flex;align-items:center;cursor:pointer';
    const body = el('div'); box.append(head, body);
    const line = (t, cls = 'ioNote') => body.append(el('p', {className: cls, textContent: t}));
    const pick = (label, value, options, set) => { const l = el('label', {textContent: label + ' '}), s = el('select'); s.style.cssText = 'min-height:44px;max-width:100%'; for (const [v, t] of options) s.append(el('option', {value: v, textContent: t})); s.value = value; s.onchange = () => { set(s.value); draw(); }; l.append(s); body.append(l); };
    const act = (label, run, why) => { const row = el('div', {className: 'ioTripOffer'}); body.append(row); const b = actionButton(row, label, run); if (why) { b.disabled = true; b.dataset.ioLocked = '1'; b.setAttribute('aria-disabled', 'true'); row.append(el('p', {className: 'ioWhy', textContent: why + '.'})); } return b; };
    const draw = () => {
      body.replaceChildren();
      for (const x of r.away) {
        line(x.name + ': ' + (x.mission ? '"' + x.mission.title + '", ' : '') + x.status + '. Last seen at ' + (x.lastKnown.name ?? 'an unknown place') + ' on day ' + x.lastKnown.day + '. Meeting place: ' + (x.meet.name ?? 'unknown') + (x.order === 'wait' ? '' : ', about day ' + x.expected) + (x.overdue ? ' (overdue)' : '') + (x.commander ? '. Under ' + x.commander.name : '') + (x.share ? '. Brings you ' + x.share + '% of what they earn' : '') + '.', 'ioRetinueAway');
        if (x.ransom) { line(x.name + ' is held captive. Their captor asks ' + x.ransom + ' gold.', 'ioWhy'); act('Pay ' + x.ransom + ' gold for ' + x.name, send('ransom', {officer: x.id})); }
        if (x.beside && x.order !== 'mission') act('Call ' + x.name + ' back to you', send('recall', {officer: x.id}));
      }
      for (const x of r.shared) { line('"' + x.title + '", led by ' + x.leaderName + ', with ' + x.participants.map(p => p.name).join(', ') + '. Ends about day ' + x.due + '.'); act('Call off "' + x.title + '"', send('call-off', {mission: x.mission})); }
      for (const x of r.reports.slice(0, 4)) if (x.event === 'reunited' || /ended|left|not return/.test(x.event)) line('Day ' + x.day + ': ' + (x.name ?? 'Someone') + (x.event === 'reunited' ? ' met you again at ' + x.placeName + (x.mission ? '. "' + x.title + '": ' + x.result + ', earned ' + x.earned + ' gold and gave you ' + x.paid : '') : ' \u2014 ' + x.event + (x.title ? ': "' + x.title + '", ' + x.result : '')) + '.', 'ioRetinueReport');
      for (const p of r.people) if (p.record) line(p.name + (p.record.title ? ' (' + p.record.title.toLowerCase() + ')' : '') + ': ' + p.record.missions + (p.record.missions === 1 ? ' mission' : ' missions') + ' for you, ' + p.record.led + ' in command.' + (p.record.recent.length ? ' Day ' + p.record.recent[0].day + ': ' + p.record.recent[0].why + (p.record.recent[0].change > 0 ? ' (closer to you)' : p.record.recent[0].change < 0 ? ' (further from you)' : '') + '.' : ''), 'ioNote ioRecord');
      if (r.lordBusy) { line('You are on "' + r.lordBusy.title + '" until about day ' + r.lordBusy.due + '.'); return; }
      const m = r.missions.find(x => x.id === P.mission) ?? r.missions[0], chosen = r.people.filter(p => P.people.has(p.id) && !p.joinWhy).map(p => p.id).slice(0, 4);
      if (m) {
        pick('Mission', m.id, r.missions.map(x => [x.id, x.title + ' (' + x.reward.gold + ' gold, ' + x.regionName + ')']), v => { P.mission = v; });
        line(m.objective + ' ' + days(m.days) + ', costs ' + m.cost.gold + ' gold and ' + m.cost.food + ' food, difficulty ' + m.difficulty + '. Reward ' + m.reward.gold + ' gold.');
        line('Someone you send pays the costs and keeps the reward, and brings you ' + r.share.percent + '% (' + m.remittance + ' gold for full success) when you meet again. If you go alone, you keep it all.');
        for (const x of m.dispatch) { const p = r.people.find(q => q.id === x.id); if (p) act('Send ' + p.name, send('dispatch', {mission: m.id, officer: x.id, ...(P.place && !onRoad ? {meet: P.place} : {})}), x.why); }
        if (!onRoad) act('Go alone', () => api('/decide', {missionId: m.id, decision: 'accept', approach: m.approaches.find(a => !['assault', 'defend'].includes(a)), soldiers: 0}), !m.eligibleLord ? 'You are not eligible for this mission' : m.needsTroops ? 'This mission needs soldiers' : null);
      } else line('No open missions in your realm today.');
      if (onRoad) return;
      line('Choose people to bring on the mission, or to give orders to:');
      for (const p of r.people) { const l = el('label'), c = el('input', {type: 'checkbox', checked: P.people.has(p.id) && !p.joinWhy, disabled: !!p.joinWhy}); l.style.cssText = 'display:flex;gap:.5rem;align-items:center;min-height:44px'; c.dataset.person = p.id; c.onchange = () => { c.checked ? P.people.add(p.id) : P.people.delete(p.id); draw(); }; l.append(c, p.name + (p.bond === 'child' ? ' (your child)' : p.bond === 'protege' ? ' (your apprentice)' : '') + (p.joinWhy ? ': ' + p.joinWhy : '')); body.append(l); }
      if (!chosen.length) return;
      const nm = id => r.people.find(p => p.id === id)?.name, leaders = chosen.filter(x => r.people.find(p => p.id === x).mayLead), leader = leaders.includes(P.leader) ? P.leader : '';
      if (m) {
        if (leaders.length) pick('Leader', leader, [['', 'You'], ...leaders.map(x => [x, nm(x)])], v => { P.leader = v; });
        const terms = {mission: m.id, companions: chosen, ...(leader ? {leader} : {})}, a = r.asked, same = a && a.mission === m.id && (a.leader === leader || !leader && !chosen.includes(a.leader)) && a.companions.length === chosen.length && a.companions.every(x => chosen.includes(x));
        act('Ask them to join "' + m.title + '"', send('invite', terms));
        if (same) { for (const x of a.answers) line(x.name + (x.yes ? ' accepts. ' : ' declines. ') + x.why + '.', 'ioRetinueAnswer'); line('Shares for full success: ' + a.terms.map(t => t.name + ' ' + t.gold + ' gold, ' + t.experience + ' experience' + (t.role === 'leader' ? ' (leader)' : '')).join('; ') + '. You pay the costs.', 'ioRetinueTerms'); act('Begin the mission on these terms', send('begin', terms), a.answers.some(x => !x.yes) ? 'Someone declined: leave them out and ask again' : null); }
      }
      const officers = chosen.filter(x => r.people.find(p => p.id === x).bond === 'officer'); if (!officers.length) return;
      pick('Meeting place', P.place, [['', 'Here'], ...(ex.places ?? []).filter(p => ['city', 'village', 'fortress'].includes(p.type)).map(p => [p.id, p.name]), ...(ex.neighborPlaces ?? []).map(p => [p.id, p.name + ', ' + p.region])], v => { P.place = v; });
      const order = {officers, commander: officers[0]}, who = officers.map(nm).join(', ');
      act('Order ' + who + ' to wait here under ' + nm(officers[0]), send('order', {...order, order: 'wait'}));
      if (P.place) act('Order ' + who + ' to ride to the meeting place under ' + nm(officers[0]), send('order', {...order, order: 'rendezvous', place: P.place}));
    };
    draw(); return box;
  }
  function travelCard(j, jv) {
    const named = window.__ioLastState?.army?.journey ?? ctx.state?.army?.journey ?? null;
    const to = jv?.to?.name ?? named?.destinationName ?? view.establishments.find(e => e.id === j.destination)?.name ?? (j.destination === view.place.id ? view.place.name : 'your destination');
    const total = jv?.totalDays ?? Math.max(1, (j.due ?? view.day) - (j.departed ?? view.day));
    const dayN = jv?.dayOfJourney ?? Math.min(total, Math.max(1, view.day - (j.departed ?? view.day) + 1));
    const due = jv?.arrivalDay ?? j.due, left = jv?.daysRemaining ?? Math.max(0, due - view.day);
    const card = el('div', {className: 'ioTownTravel ioCard'}); card.setAttribute('role', 'region'); card.setAttribute('aria-label', 'Your journey');
    card.append(el('h4', {textContent: (jv?.returning ? 'Returning to ' : 'Travelling to ') + to + (jv?.to?.kingdom ? ', ' + jv.to.kingdom : '')}));
    const where = [jv?.from?.name ? 'From ' + jv.from.name : null, jv?.heading ? 'heading ' + jv.heading : null,
      jv?.via?.length ? 'by way of ' + jv.via.join(', ') : null].filter(Boolean).join(' \u00b7 ');
    if (where) card.append(el('p', {className: 'ioNote ioTripWhere', textContent: where + '.'}));
    if (jv?.near?.name) card.append(el('p', {className: 'ioNote ioTripNear', textContent: (jv.near.name === jv.from?.name ? 'Just out of ' : 'Now near ') + jv.near.name + '.'}));
    if (jv?.companions?.length) card.append(el('p', {className: 'ioNote ioTripParty', textContent: 'Travelling with you: ' + jv.companions.map(x => x.name + (x.health < 100 ? ' (health ' + Math.round(x.health) + ')' : '')).join(', ') + '.'}));
    // lane #12: stopped on the road (travel-view.js journeyView.paused); the stop itself is answered in its own card
    if (jv?.paused) card.append(el('p', {className: 'ioTripPaused', role: 'status', style: 'scroll-margin-top:8rem;font-weight:600', textContent: 'Stopped on the road near ' + (jv.paused.at?.name ?? 'the road') + ': your party waits where it stands' + (jv.paused.held ? ' (held ' + jv.paused.held + (jv.paused.held === 1 ? ' day' : ' days') + ')' : '') + '. Answer whoever stopped you, or resume your journey.'}));
    const bar = el('div', {className: 'ioTownTrip'}); for (const [k, x] of [['role', 'progressbar'], ['aria-valuemin', '0'], ['aria-valuemax', String(total)], ['aria-valuenow', String(dayN)], ['aria-label', 'Journey: day ' + dayN + ' of ' + total]]) bar.setAttribute(k, x);
    const fill = el('span'); fill.style.width = Math.round(100 * (jv?.progress ?? Math.max(0, dayN - 1) / total)) + '%'; bar.append(fill); card.append(bar);
    const at = jv?.arrivesAt ? new Date(jv.arrivesAt) : null;
    card.append(el('p', {className: 'ioTripDay', textContent: 'Day ' + dayN + ' of ' + total + ' \u00b7 arrives on day ' + due + (at && !isNaN(at) ? ' (about ' + at.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}) + ')' : '') + (left ? ' \u00b7 ' + left + (left === 1 ? ' day' : ' days') + ' to go' : ' \u00b7 arriving today') + '.'}));
    card.append(el('p', {className: 'ioNote', textContent: 'You are on the road: towns, people and buildings open again when you arrive.'}));
    if (tripOutcome && Date.now() - tripOutcome.at < 300000) card.append(tripBox(tripOutcome));
    const acts = el('div', {className: 'ioTripActs'}); card.append(acts);
    const offer = (o, label, action, fallbackWhy) => {
      const row = el('div', {className: 'ioTripOffer'}); acts.append(row);
      const b = actionButton(row, label, () => api('/army', {action}));
      b.dataset.ioKey = 'journey:' + action;
      if (o?.text) row.append(el('p', {className: 'ioNote', textContent: o.text}));
      if (o && !o.available) { b.disabled = true; b.dataset.ioLocked = '1'; b.setAttribute('aria-disabled', 'true'); row.append(el('p', {className: 'ioWhy', textContent: o.text ?? fallbackWhy})); }
      return b;
    };
    if (jv) {
      const rr = offer(jv.reroute, jv.reroute?.available ? 'Take the shorter road (arrive day ' + jv.reroute.arrivalDay + ')' : 'Take a shorter road', 'reroute', 'No shorter road from here: this is already the best road.');
      mountRerouteBanner(card, jv, {run: () => rr.click()}); // one-time notice, the same server offer
      if (jv.stop) offer(jv.stop, jv.stop.available ? 'Stop at ' + (jv.stop.at?.name ?? 'the next place') + ' (arrive day ' + jv.stop.arrivalDay + ')' : 'Stop at the next place', 'stop', 'There is no place to stop before your destination.');
      const tb = jv.turnBack;
      offer(tb, tb?.kind === 'stay' ? 'Stay at ' + (tb.to?.name ?? 'where you are') : tb?.available ? 'Turn back to ' + (tb.to?.name ?? 'where you set out') : 'Turn back', 'turn-back', 'You cannot turn back now.');
    } else actionButton(acts, 'Turn back from the journey', () => api('/army', {action: 'turn-back'}));
    acts.append(nav('Follow the journey on the atlas', 'Map'));
    // #23 roadActivities: what can be done on the road, each opening where it is done; the rest say why not
    const can = (jv?.activities ?? []).filter(x => x.key !== 'route');
    if (can.length) {
      const box = el('details', {className: 'ioTripCan'}); box.open = !root.dataset.ioTripCanClosed;
      box.ontoggle = () => { if (box.open) delete root.dataset.ioTripCanClosed; else root.dataset.ioTripCanClosed = '1'; };
      box.append(el('summary', {textContent: 'On the road you can…'}));
      const ul = el('ul', {className: 'ioTripCanList'}); box.append(ul);
      for (const x of can) {
        const li = el('li', {className: x.available ? 'ioCan' : 'ioCannot'}); ul.append(li);
        const page = ROAD_PAGES[x.key];
        if (x.available && page) { const b = nav(x.label, page); b.dataset.ioKey = 'road:' + x.key; li.append(b); }
        else if (x.available && x.key === 'encounter') li.append(el('span', {textContent: x.label + ' (above).'}));
        else if (x.available) li.append(el('span', {textContent: x.label}));
        else { const b = el('button', {type: 'button', textContent: x.label, disabled: true}); b.setAttribute('aria-describedby', 'ioWhy-' + x.key); li.append(b, el('p', {className: 'ioWhy', id: 'ioWhy-' + x.key, textContent: x.why ?? 'Not available on the road.'})); }
      }
      card.append(box);
    }
    return card;
  }
  function tripBox(o) { // same markup as action-outcome.js results (mark, body, changes, dismiss)
    const box = el('div', {className: 'ioOutcome ioTripOutcome ' + (o.error ? 'err' : 'ok')}); box.setAttribute('role', o.error ? 'alert' : 'status');
    const mark = el('span', {className: 'ioOutcomeMark', textContent: o.error ? '!' : '\u2713'}); mark.setAttribute('aria-hidden', 'true');
    const body = el('div', {className: 'ioOutcomeBody'}); body.append(el('strong', {textContent: o.title}));
    for (const line of o.lines ?? []) body.append(el('p', {textContent: line}));
    if (o.changes?.length) { const c = el('p', {className: 'ioOutcomeChanges'}); for (const x of o.changes) c.append(el('span', {textContent: x})); body.append(c); }
    const tools = el('div', {className: 'ioOutcomeTools'});
    const x = el('button', {type: 'button', className: 'ioOutcomeX', textContent: '\u00d7'}); x.setAttribute('aria-label', 'Dismiss this result');
    x.onclick = () => { tripOutcome = null; box.remove(); }; tools.append(x);
    box.append(mark, body, tools);
    return box;
  }
  function showTrip(o) { tripOutcome = {...o, at: Date.now()}; const card = root.querySelector('.ioTownTravel'); if (!card) return false; card.querySelector('.ioTripOutcome')?.remove(); card.querySelector('.ioTripActs')?.before(tripBox(tripOutcome)); return true; }
  const boutParty = new Set(); let boutTarget = null; // choices not yet sent; the server checks both
  // A friendly bout with whoever stopped you (personal-combat.js). The server resolves every round.
  function boutControls(box, bout, enc) {
    const send = body => () => api('/personal-combat', body), note = text => box.append(el('p', {className: 'ioNote', textContent: text}));
    if (bout.status === 'offer' && bout.hostile) {
      if (!bout.available) { if (enc.name) note('Fight: ' + bout.reason + '.'); return; }
      note((bout.companions.length ? bout.companions.map(x => x.name).join(', ') + ' will stand with you. ' : '') + 'Fighting uses no activity turn. If you are beaten or yield they take twice what they ask.');
      actionButton(box, 'Fight', send({action: 'start'})); return;
    }
    if (bout.status === 'offer') {
      if (!bout.available) { note('Friendly bout: ' + bout.reason + '.'); return; }
      note('Or offer a friendly bout. It uses one of today\u2019s activity turns. Nobody can die and nothing is wagered, but anyone who goes down is wounded.');
      actionButton(box, 'Spar with ' + enc.name, send({action: 'start'}));
      if (!bout.companions.length) return;
      const most = Math.min(4, bout.seconds.length), words = ['one', 'two', 'three', 'four', 'five'];
      if (!most) { note('Your companions would stand with you, but ' + enc.name + ' has nobody to match them.'); return; }
      note('Or fight side against side. Choose up to ' + words[most - 1] + ' to stand with you. ' + enc.name + ' would call on, in this order: ' + bout.seconds.map(x => x.name).join(', ') + '.');
      const picks = el('div', {role: 'group'}); picks.setAttribute('aria-label', 'Companions'); picks.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin:8px 0'; box.append(picks);
      const chosen = () => bout.companions.filter(c => boutParty.has(c.id)).map(c => c.id).slice(0, most);
      const go = actionButton(box, 'Spar beside your companions', () => api('/personal-combat', {action: 'start', companions: chosen()}));
      const paint = () => {
        const n = chosen().length;
        for (const p of picks.children) { const on = chosen().includes(p.dataset.id); p.setAttribute('aria-pressed', String(on)); p.textContent = (on ? '\u2713 ' : '') + p.dataset.name; p.disabled = !on && n >= most; }
        go.textContent = n ? 'Spar ' + words[n] + ' against ' + words[n] : 'Choose companions to fight beside you'; go.disabled = !n;
      };
      for (const c of bout.companions) {
        const p = el('button', {type: 'button', className: 'ioTownAct'}); p.dataset.id = c.id; p.dataset.name = c.name;
        p.onclick = () => { if (!boutParty.delete(c.id)) boutParty.add(c.id); paint(); }; picks.append(p);
      }
      paint(); return;
    }
    const STATE = {down: 'down', surrendered: 'yielded', retreated: 'withdrew'}, active = bout.status === 'active';
    const foes = bout.fighters.filter(f => f.side === 1 && f.status === 'fighting'), choosing = active && foes.length > 1;
    const target = () => foes.find(f => f.id === boutTarget) ?? foes[0];
    const bar = (label, value, colour) => { const p = el('progress', {max: 100, value}); p.style.cssText = 'flex:1 1 0;width:0;min-width:0;height:10px;accent-color:' + colour; p.setAttribute('aria-label', label + ' ' + value + ' of 100'); const row = el('span', {}, el('span', {textContent: label + ' ' + value}), p); row.style.cssText = 'display:flex;gap:6px;align-items:center;font-size:12px;min-width:0'; row.firstChild.style.cssText = 'flex:none;width:6em;white-space:nowrap'; return row; };
    box.append(el('h5', {textContent: active ? (bout.hostile ? 'Fight, round ' : 'Friendly bout, round ') + (bout.round + 1) : (bout.hostile ? 'The fight is over: ' : 'The bout is over: ') + ({won: 'you won', lost: 'you lost', draw: 'neither side won'})[bout.result]}));
    if (!active) {
      const left = side => bout.fighters.filter(f => f.side === side && f.status === 'fighting').length, size = side => bout.fighters.filter(f => f.side === side).length, hurt = bout.fighters.filter(f => bout.wounded.includes(f.id)).map(f => f.you ? 'you' : f.name);
      note('Still standing: ' + left(0) + ' of ' + size(0) + ' on your side, ' + left(1) + ' of ' + size(1) + ' on theirs. ' + (hurt.length ? 'Went down and carry a wound that will heal: ' + hurt.join(', ') + '.' : 'Nobody was wounded.'));
    }
    // Two columns, yours and theirs. While there is a choice, an opponent's card is the button that picks your target.
    const list = el('div', {className: 'ioBout'}), cards = []; list.style.cssText = 'display:grid;gap:8px;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start'; box.append(list);
    for (const side of [0, 1]) {
      const col = el('div', {role: 'group'}, el('strong', {textContent: side ? 'Opponents' : 'Your side'})); col.setAttribute('aria-label', side ? 'Opponents' : 'Your side'); col.style.cssText = 'display:grid;gap:6px;min-width:0'; list.append(col);
      for (const f of bout.fighters.filter(x => x.side === side)) {
        const up = f.status === 'fighting', pick = side === 1 && up && choosing, name = el('strong', {textContent: (f.you ? 'You' : f.name) + (up ? '' : ', ' + (STATE[f.status] ?? f.status))});
        const card = el(pick ? 'button' : 'div', {className: 'ioBoutCard'}, name, el('span', {textContent: f.weapon + ', armour ' + f.protection}), bar('Health', f.hp, '#a33b2e'), bar('Stamina', f.stamina, '#5c86a8'));
        card.lastChild.previousSibling.previousSibling.style.fontSize = '12px';
        card.style.cssText = 'display:grid;grid-template-columns:minmax(0,1fr);gap:2px;width:100%;min-width:0;margin:0;padding:6px;box-sizing:border-box;text-align:left;font-size:14px;overflow-wrap:anywhere;border:2px solid ' + (side ? '#a33b2e55' : '#5c86a888') + ';border-radius:6px;opacity:' + (up ? 1 : .6);
        if (pick) { card.type = 'button'; card.dataset.id = f.id; card.dataset.name = f.name; card.onclick = () => { boutTarget = f.id; aim(); }; cards.push(card); }
        col.append(card);
      }
    }
    const labels = {attack: 'Strike', heavy: 'Heavy strike', block: 'Block', parry: 'Parry', dodge: 'Dodge', recover: 'Catch your breath', surrender: 'Yield', retreat: 'Break away'};
    const acts = el('div', {className: 'ioBoutActs'}), blows = []; acts.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin:8px 0';
    if (choosing) note('Tap an opponent to choose whom you strike. Your companions choose for themselves.');
    box.append(acts);
    for (const a of bout.actions) {
      const blow = ['attack', 'heavy'].includes(a), b = actionButton(acts, labels[a], () => api('/personal-combat', blow ? {action: a, target: target()?.id} : {action: a}));
      if (blow && choosing) blows.push([b, labels[a]]);
    }
    const aim = () => {
      for (const c of cards) { const on = c.dataset.id === target().id; c.setAttribute('aria-pressed', String(on)); c.style.borderColor = on ? '#c9962b' : '#a33b2e55'; c.firstChild.textContent = (on ? '\u25b6 ' : '') + c.dataset.name; }
      for (const [b, label] of blows) b.textContent = label + ': ' + target().name;
    };
    if (choosing) aim();
    const said = el('div', {role: 'status'}); for (const line of bout.events.slice(-10)) said.append(el('p', {textContent: line}));
    if (bout.events.length > 10) said.prepend(el('details', {}, el('summary', {textContent: 'Earlier in the bout'}), ...bout.events.slice(0, -10).map(line => el('p', {textContent: line}))));
    box.append(said);
  }
  function actionButton(parent, label, run, {confirmText} = {}) {
    const b = el('button', {type: 'button', textContent: label, className: 'ioTownAct'});
    b.onclick = async () => {
      if (confirmText && !(await (await import('/ui-kit.js')).askConfirm(confirmText))) return;
      if (b.dataset.ioLocked || b.getAttribute('aria-busy') === 'true') return;
      const trip = !!b.closest('.ioTownTravel');
      b.disabled = true; b.setAttribute('aria-busy', 'true'); b.classList.add('ioPending'); const status = document.getElementById('status');
      // #21: say what the server did (its reply, the journal entry, the gold/food it changed), read after the refresh
      const before = window.__ioLastState, log0 = (window.__ioPostLog ?? []).length;
      try {
        await run(); if (status) status.textContent = ''; await load(); await ctx.onChanged?.();
        const m = await window.ioOutcomeUi?.().catch(() => null);
        const o = m?.describeOutcome({label, before, after: window.__ioLastState, responses: (window.__ioPostLog ?? []).slice(log0).map(x => x.d)});
        if (trip) showTrip({title: o?.title ?? label, lines: o?.lines ?? [], changes: o?.changes ?? []});
        if (!trip || !root.querySelector('.ioTownTravel')) flash(o ? [o.title, ...o.lines, ...o.changes].join(' \u00b7 ') : label + ' \u2014 done.');
      }
      catch (e) { if (status) status.textContent = trip ? '' : e.message; if (!(trip && showTrip({error: true, title: label + ' \u2014 not done', lines: [e.message.charAt(0).toUpperCase() + e.message.slice(1)]}))) flash(e.message, true); }
      finally { b.disabled = false; b.removeAttribute('aria-busy'); b.classList.remove('ioPending'); }
    };
    parent.append(b); return b;
  }
  // The conversation, kept in the scene: who is speaking, what they said, what you can do next, and the way back.
  function conversationCard() {
    const who = view.people.find(p => p.id === talk.contact);
    const card = el('div', {className: 'ioTownConversation ioCard', role: 'region', ariaLabel: 'Conversation with ' + talk.name});
    // the speaker's face beside their name: the approved portrait assigned to this person (cinematic person -> portrait
    // contract, server-gated) when there is one, else the same procedural face the roster draws for this id and age
    const face = el('div', {className: 'ioTownPortrait ioTalkFace'}); face.style.cssText = 'flex:0 0 96px;width:96px;min-height:96px;border-radius:8px;overflow:hidden;border:1px solid #6b5532';
    face.innerHTML = portraitSVG(talk.contact, {professions: who?.professions, age: who?.age ?? talk.age ?? 40, name: talk.name, size: 96});
    artFrameLib().then(f => f.mountPortrait(face, talk.contact, {kind: 'conversation', size: 96, alt: talk.name, art: portraitArtFor(talk.contact), round: 0})).catch(() => {});
    card.append(el('div', {className: 'ioTownWho'}, face, el('div', {}, el('h4', {textContent: talk.name + (talk.kind ? ' \u2014 ' + talk.kind : '')}), el('p', {className: 'ioNote', textContent: talk.placeName ? 'Stopped you on the road ' + (talk.road ? 'near ' : 'as you arrived at ') + talk.placeName + '.' : 'Stopped you on the road.'}))));
    card.append(el('div', {className: 'ioTownTalk', role: 'log', 'aria-live': 'polite'}, ...talk.lines.map(t => el('p', {textContent: t}))));
    const row = el('div', {className: 'ioRow'});
    if (who?.present && view.viewer.present) row.append(el('button', {type: 'button', className: 'ioTownAct', textContent: 'Keep talking with ' + talk.name + ' \u2026', onclick: () => { select('person', who); panel.scrollIntoView?.({block: 'nearest'}); }}));
    else {
      // only actions the game really has: talking further needs them here in person; trade happens at the market
      row.append(el('p', {className: 'ioNote', textContent: talk.name + ' goes on their way, so you cannot talk further today; they will remember meeting you.' + (/merchant/.test(talk.kind ?? '') ? ' Their prices are not for sale on the road: trade at the regional market.' : '')}));
      if (ctx.navigate) {
        row.append(el('button', {type: 'button', className: 'ioTownAct', textContent: 'Trade at the market \u2192', title: 'Opens the Market page (buy and sell at regional prices)', onclick: () => ctx.navigate('Market')}));
        row.append(el('button', {type: 'button', className: 'ioTownAct', textContent: 'People you have met \u2192', title: 'Opens the People of the realm page', onclick: () => ctx.navigate('People of the realm')}));
      }
    }
    row.append(el('button', {type: 'button', className: 'ioTownAct', textContent: 'Farewell \u2014 back to ' + (talk.placeId === view.place.id ? view.place.name : 'the settlement'), onclick: () => { talk = null; renderHead(); }}));
    card.append(row);
    return card;
  }
  function flash(text, error) { const p = el('p', {className: error ? 'ioTownError' : 'ioTownDone', textContent: text}); panel.prepend(p); setTimeout(() => p.remove(), 7000); window.ioToast?.(text, {error}); } // the toast outlives the panel re-render that follows an action
  const nav = (label, page) => el('button', {type: 'button', textContent: label, onclick: () => ctx.navigate?.(page)});

  // Phone (lane 34d): the selected building's name, role and its one entry action in a compact bar over the bottom of
  // the town, so the way in is reachable without scrolling away from the map. It repeats the panel's own button
  // (same action, same rules); nothing new is enterable. Desktop keeps the panel below the map.
  function selectionBar(b, primary, arms, role) {
    if (!isCoarse()) return;
    const bar = el('div', {className: 'ioTownSelBar', role: 'group', ariaLabel: 'Selected: ' + b.name}), name = el('strong', {textContent: b.name});
    if (arms) name.prepend(Object.assign(el('span', {className: 'ioTownSeal'}), {innerHTML: shieldSvg(arms, 20)}));
    bar.append(el('div', {className: 'ioTownSelText'}, name, ...(role ? [el('span', {textContent: role})] : [])));
    if (primary) bar.append(el('button', {type: 'button', className: 'ioTownAct', textContent: primary.textContent, onclick: () => primary.click()}));
    bar.append(el('button', {type: 'button', className: 'ioTownSelClose', ariaLabel: 'Close', textContent: '\u00d7', onclick: () => bar.remove()}));
    stage.append(bar);
  }
  function select(kind, ref, fromList, opts = {}) {
    stage.querySelector('.ioTownSelBar')?.remove();
    if (kind === 'choose') { // several people under one tap: say who they are and let the player pick
      panel.replaceChildren(el('h4', {textContent: 'Who do you mean?'}));
      for (const p of ref.people) { const full = view.people.find(x => x.id === p.id) ?? p; panel.append(el('button', {type: 'button', className: 'ioTownAct', textContent: full.name + ((full.professions ?? []).length ? ' \u2014 ' + full.professions.join(', ').replaceAll('_', ' ') : ''), onclick: () => select('person', full, false)})); }
      return;
    }
    selected = {kind, id: ref.id, stay: !!opts.stay}; // stay: the camera keeps its place (stepping back out)
    panel.replaceChildren();
    const v = view.viewer;
    if (kind === 'figure') {
      panel.append(el('div', {className: 'ioTownWho'}, Object.assign(el('div', {className: 'ioTownPortrait'}), {innerHTML: portraitSVG({id: ref.id, name: ref.name, age: 40})}), el('div', {}, el('h4', {textContent: ref.name}), el('p', {textContent: 'Publicly known as ' + ref.role + '. Their whereabouts, company and private affairs are not known from afar.'}))));
      scene()?.events.emit('io-select', selected, fromList); return;
    }
    if (kind === 'exit' && inside) panel.append(el('button', {type: 'button', className: 'ioTownAct', textContent: 'Step back out into ' + view.place.name, onclick: () => leaveBuilding()}));
    else if (kind === 'exit') actionButton(panel, 'Step back out into ' + view.place.name, () => { returnTo = venue?.id ?? null; return api('/personal-travel', {destination: view.place.id}); });
    else if (kind === 'person' || kind === 'patron') {
      const p = view.people.find(x => x.id === ref.id) ?? {...ref, age: null, professions: [], resident: false, present: true, trust: 0};
      const card = el('div', {className: 'ioTownPerson'}), face = el('span', {className: 'ioTownWhoPic'}); face.innerHTML = portraitSVG(p.id, {professions: p.professions, age: p.age ?? 30, name: p.name, size: 88}); card.append(face); realFace(face, p.id, 88);
      const known = p.acquaintance;
      card.append(el('div', {}, el('h4', {textContent: p.name}), el('p', {className: 'ioTownRole', textContent: [p.role ?? p.schedule?.role ?? p.occupation, p.age ? p.age + ' years' : null, p.house].filter(Boolean).join(' \u00b7 ')}),
        el('p', {textContent: (p.resident ? 'Lives here' : p.commuter || p.duty ? 'Comes here for their duties' : 'Visiting') + '. ' + regard(p.trust) + (known ? ' You have spoken ' + (known.meetings === 1 ? 'once' : known.meetings + ' times') + ', last on day ' + known.lastDay + (known.talkedToday ? ' (today)' : '') + '.' : ' You have not met.')})));
      panel.append(card);
      const sc = p.present ? p.schedule : null;
      if (sc) {
        panel.append(el('p', {className: 'ioTownLife', textContent: (view.life?.label ?? 'Now') + ': ' + sc.activity + (sc.indoors && sc.buildingName && !insideView ? ' (inside ' + (sc.at === 'house' ? 'a dwelling' : sc.buildingName) + ')' : '') + '.'}));
        const b = sc.building && map.buildings.find(x => x.id === sc.building), canGo = v.present && !venue && !inside && !ex?.encounter;
        if (canGo && sc.indoors && INSIDE.includes(sc.at) && !(view.place.type === 'religious' && sc.at === 'stable'))
          panel.append(el('button', {type: 'button', className: 'ioTownAct', textContent: sc.at === 'house' ? 'Knock at the door and go in' : 'Go into the ' + (b?.name ?? sc.buildingName), onclick: () => enterBuilding({id: sc.building, kind: sc.at, name: b?.name ?? sc.buildingName})}));
        else if (canGo && sc.at === 'tavern' && view.hospitality?.tavern) actionButton(panel, 'Join them at ' + view.hospitality.tavern.name, () => api('/personal-travel', {destination: view.hospitality.tavern.id}));
      }
      const partners = new Set((ctx.state?.options?.courtship?.partners ?? []).map(x => x.id));
      if (p.house || p.professions?.length || p.trust != null) panel.append(el('dl', {className: 'ioTownFacts'}, ...[['Household', p.house], ['Work', (p.professions ?? []).map(x => x.replaceAll('_', ' ')).join(', ') || null], ['Faith', p.faith], ['Their regard for you', p.trust != null ? regardWord(p.trust) : null]].filter(r => r[1] != null && r[1] !== '').flatMap(([k, val]) => [el('dt', {textContent: k}), el('dd', {textContent: String(val)})])));
      if (kind === 'patron' || (v.present && p.present)) {
        // Anyone here can be approached: you walk over, they stop, and you talk (no world time passes).
        if (ref.requiresConsent || p.requiresConsent) actionButton(panel, 'Ask ' + p.name + ' to agree to talk', () => api('/conversation-consent', {other: p.id, accept: true}));
        speakButton(panel, p);
        // Phase III society (renderer-independent server rules; every refusal is explained by the server)
        const soc = (label, body, confirmText) => actionButton(panel, label, () => api('/society', body), confirmText ? {confirmText} : {});
        if (p.employment) panel.append(el('p', {className: 'ioNote', textContent: p.name + ' works as ' + String(p.employment.profession ?? 'a hand').replaceAll('_', ' ') + ' for ' + p.employment.employer + '.'}));
        if (p.friends?.length) panel.append(el('p', {className: 'ioNote', textContent: 'Known friends: ' + p.friends.map(f => f.name ?? f).join(', ') + '.'}));
        soc('Offer ' + p.name + ' your friendship', {system: 'relationships', action: 'befriend', other: p.id});
        soc('Give ' + p.name + ' a gift of 5 gold', {system: 'relationships', action: 'gift', other: p.id, gold: 5});
        if ((p.professions ?? []).length) soc('Ask ' + p.name + ' to teach you their craft', {system: 'mentorship', action: 'request', other: p.id, profession: p.professions[0]});
        soc('Write ' + p.name + ' a warm greeting (a letter travels by road)', {system: 'correspondence', action: 'send', to: p.id, template: 'greeting', choices: {tone: 'warm'}});
        const work = (p.professions ?? []).join(' ');
        if (/merchant|trader|shop|baker|brewer|butcher/.test(work)) panel.append(nav('Trade at the market', 'Market'));
        if (work) panel.append(nav('Ask about work, apprenticeship or training', 'Professions'));
        if ((p.rank ?? 0) >= 3) panel.append(nav('Seek favour at court', 'Court'));
      }
      if (kind !== 'patron' && v.present && p.present) {
        actionButton(panel, 'Invite ' + p.name + ' to dinner at your table (costs gold and food)', () => api('/hospitality', {action: 'host', kind: 'dinner', guests: [p.id], honored: p.id}));
        if (partners.has(p.id)) {
          const pb = actionButton(panel, 'Propose marriage to ' + p.name, () => api('/dynastic', {action: 'propose', other: p.id, gold: 0}), {confirmText: 'They accept once their trust in you reaches 60 (now ' + (p.trust ?? 0) + '). Propose now?'});
          // #21 precondition shown up front (dynastic.js): courtship must be allowed by you (players start with it off)
          if (window.__ioLastState?.actor?.romance?.courtshipEnabled !== true) { pb.disabled = true; pb.title = 'Courtship is off for you: allow it under Character › Courtship & marriage first.'; panel.append(el('p', {className: 'ioNote ioWhy', textContent: pb.title})); }
        }
      } else if (kind !== 'patron') panel.append(el('p', {className: 'ioNote', textContent: !p.present ? p.name + ' is away from home right now.' : 'You are not in ' + view.place.name + '. Travel here to meet ' + p.name + ' in person.'})); // #21: never "travel here" to someone already beside you
    } else {
      const b = ref, note = el('p', {className: 'ioNote'}), entry = entryFor({view, building: b, venue, inside, encounter: ex?.encounter, enterable: INSIDE, venues: VENUES}), role = roleOf(b, view);
      const arms = bearsArms(b) ? view.place.arms ?? null : null, name = el('h4', {textContent: b.name});
      if (arms) name.prepend(Object.assign(el('span', {className: 'ioTownSeal', title: 'Arms of ' + arms.of}), {innerHTML: shieldSvg(arms, 22)})); // lane 34d: the lord's arms mark the seat
      panel.append(name); if (role) panel.append(el('p', {className: 'ioTownRole', textContent: role})); panel.append(note);
      const here = v.present && !venue && !inside;
      let primary = null;
      if (entry.kind === 'interior') {
        const n = view.people.filter(p => p.present && p.schedule?.building === b.id).length;
        primary = el('button', {type: 'button', className: 'ioTownAct', textContent: entry.label, onclick: () => enterBuilding(b)});
        panel.append(el('p', {className: 'ioNote', textContent: n ? n + (n === 1 ? ' person is' : ' people are') + ' inside. Going in is a short walk: no time passes.' : 'Nobody you know is inside just now. Going in is a short walk: no time passes.'}), primary);
      }
      if (b.placeId && VENUES.includes(b.kind)) {
        note.textContent = (b.kind === 'tavern' ? 'Meals, a bed and the people of ' + view.place.name + '. Conversations happen inside.' : 'Books and scholars. Study and patronage are on the Guilds page.') + (here ? ' Going in is a short walk: no time passes.' : ' Travel to ' + view.place.name + ' first.');
        if (here && ex?.encounter) panel.append(el('p', {className: 'ioTownAway', textContent: 'Answer ' + ex.encounter.name + ' (above) before going anywhere.'}));
        else if (entry.kind === 'venue') primary = actionButton(panel, entry.label, () => api('/personal-travel', {destination: entry.destination}));
      } else if (b.site) {
        note.textContent = 'A property site in ' + view.place.name + '. Properties are bought, worked and defended from the Campaigns page.';
        panel.append(nav('Open Campaigns', 'Campaigns'));
      } else if (b.kind === 'market') {
        const m = view.region.market;
        note.textContent = m ? 'Stock in ' + view.region.name + ': ' + Object.entries(m).map(([k, q]) => k + ' ' + q).join(', ') + '.' : 'You can trade only in your own region.';
        if (v.present) { actionButton(panel, 'Buy 5 food', () => api('/trade', {good: 'food', count: 5, buy: true})); actionButton(panel, 'Sell 5 food', () => api('/trade', {good: 'food', count: 5, buy: false})); }
        panel.append(nav('Open the full market', 'Market'));
      } else if (view.place.type === 'religious' && ['hall', 'chapel', 'library', 'stable'].includes(b.kind)) {
        religiousPanel(b, note, v);
      } else if (b.kind === 'hall' || b.kind === 'keep') {
        note.textContent = view.region.ruler ? view.region.name + ' is ruled by ' + view.region.ruler + '. Fealty, petitions and offices are handled at court.' : 'No ruler sits here.';
        panel.append(nav('Go to Fealty', 'Fealty'));
      } else if (b.kind === 'chapel') { note.textContent = 'A place of worship. Faith, rites and sacred study are on the Beliefs page.'; panel.append(nav('Go to Beliefs', 'Beliefs')); }
      else if (b.kind === 'smithy') note.textContent = 'The forge: smiths and their apprentices work here by day. Repairs and lessons are offered inside.';
      else if (b.kind === 'barracks') note.textContent = 'The garrison\u2019s quarters. Soldiers drill here by day and keep the watch by rota.';
      else if (b.kind === 'stable') note.textContent = 'Horses, tack and the people who keep them.';
      selectionBar(b, primary, arms, role);
      if (opts.keyboard) (primary ?? panel.querySelector('button'))?.focus(); // keyboard: Return on the town selects, Return again goes in
    }
    for (const x of list.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x.dataset.id === ref.id));
    scene()?.events.emit('io-select', selected, fromList);
  }

  async function renderGear() {
    root.querySelector('.ioGear')?.remove();
    const box = el('div', {className: 'ioGear ioCard'}); head.after(box);
    box.append(el('h4', {textContent: 'Your equipment'}));
    let gear;
    try { gear = (await api('/state')).gear; } catch (e) { box.append(el('p', {className: 'ioTownError', textContent: e.message})); return; }
    const slots = Object.entries(gear?.slots ?? {});
    box.append(el('p', {className: 'ioNote', textContent: slots.length ? 'Equipped: ' + slots.map(([s, n]) => s + ' \u2014 ' + (n ?? 'nothing')).join('; ') + '. Equipped items add their bonus to the matching skill and wear down with use.' : 'Nothing equipped. Equipped items add a bonus to one skill and wear down with use.'}));
    if (!gear?.items?.length) box.append(el('p', {className: 'ioNote', textContent: gear?.legacy ? 'You have ' + gear.legacy + ' older possessions that will appear here once you equip one from Life.' : 'You own no equipment yet. Crafting (Guilds) and some missions grant items.'}));
    const grid = el('div', {className: 'ioGearGrid'}); box.append(grid);
    for (const it of gear?.items ?? []) {
      const [sheet, idx] = iconFor(it.type), icon = el('span', {className: 'ioGearIcon'}); icon.setAttribute('aria-hidden', 'true');
      icon.style.backgroundImage = 'url(' + SHEETS[sheet] + ')'; icon.style.backgroundPosition = -(idx % 12) * 32 + 'px ' + -Math.floor(idx / 12) * 32 + 'px';
      const row = el('div', {className: 'ioGearItem' + (it.equipped ? ' on' : '')}, icon, el('span', {textContent: it.label + (it.slot ? ' (' + it.slot + (it.bonus ? ', +' + it.bonus + ' ' + (it.skill ?? '') : '') + ')' : '') + (it.durability != null ? ' \u00b7 condition ' + it.durability : '') + (it.equipped ? ' \u00b7 equipped' : '')}));
      if (!it.equipped && it.usable) actionButton(row, 'Equip', async () => { await api('/equip', {item: it.id}); await renderGear(); });
      else if (!it.equipped) row.append(el('em', {textContent: it.needs ? ' needs an active ' + it.needs + ' profession' : it.durability === 0 ? ' worn out' : ' cannot be equipped'}));
      grid.append(row);
    }
  }
  const iconFor = type => {
    const k = [[/blade|sword/, 'combat'], [/shield/, 'shield'], [/herbal|medical/, 'potion'], [/book|manuscript|grimoire|ledger|cipher|chart|scroll/, 'book'], [/farm/, 'farm'], [/hammer|tools|compass|staff/, 'tool'], [/riding/, 'riding'], [/seal|stone|relic/, 'key'], [/token/, 'keepsake']].find(([re]) => re.test(type));
    return ITEM_ICONS[k?.[1] ?? 'chest'];
  };

  // --- Phaser scenes ------------------------------------------------------------------------------
  const scene = () => game?.scene.getScene(mode());
  function show() { showNow(); watchDraw(); }
  function showNow() {
    refitToStage(game, stage); // the game follows the stage before a scene starts (entry, Retry, wake)
    const target = mode(), other = target === 'town' ? 'interior' : 'town';
    if (game.scene.isActive(other)) { // fade, but never depend on the fade finishing (a hidden page can stall it)
      let done = false; const swap = () => { if (done || destroyed) return; if (!stage.clientWidth) return void setTimeout(swap, 250); done = true; game.scene.stop(other); game.scene.start(target); }; // scenes size themselves to the stage: wait until it is visible
      const cam = game.scene.getScene(other).cameras.main; cam.fadeOut(260, 0, 0, 0); cam.once('camerafadeoutcomplete', swap); setTimeout(swap, 700);
    }
    else if (game.scene.isActive(target)) game.scene.getScene(target).scene.restart();
    else game.scene.start(target);
  }

  // Lane 39-QA: never leave a blank viewport. 1.5 s after a scene change the stage is checked from outside Phaser: a
  // collapsed game is re-measured, a scene that is not running is started again, and if it is still not drawn the
  // stage says so (with the place's illustration card) and offers a retry. The cause is logged.
  let drawGen = 0, drawTimer = 0, drawPending = false;
  const stageProblem = () => drawProblem(game, mode());
  function watchDraw() { clearTimeout(drawTimer); drawPending = true; const gen = ++drawGen; drawTimer = setTimeout(() => checkDraw(gen, 0), 1500); }
  // Lane 57: the one-shot watchdog only ran on a scene change; a scene that stopped later (or never started) stayed blank with
  // no card and no Retry. One standing check (cleared on destroy, no extra timers per scene change) arms it when the stage is
  // visible, the draw problem is real and neither a check nor a failure card is pending.
  const standing = setInterval(() => { if (destroyed) return clearInterval(standing); if (!game || document.hidden || !stage.clientWidth || stage.querySelector('.ioTownBlank, .ioTownLoading') || drawPending) return; if (stageProblem()) watchDraw(); }, 3000);
  function checkDraw(gen, n) {
    if (destroyed || gen !== drawGen) return;
    if (!stage.clientWidth || document.hidden) { drawTimer = setTimeout(() => checkDraw(gen, n), 1000); return; } // not visible: nothing to repair yet
    const why = stageProblem();
    if (!why) { drawPending = false; stage.querySelector('.ioTownBlank')?.remove(); return; }
    console.warn('settlement stage not drawn (' + (n ? 'retry failed' : 'repairing') + '):', why, {mode: mode(), stage: [stage.clientWidth, stage.clientHeight], game: game ? [game.scale.width, game.scale.height] : null});
    if (n === 0) { refitToStage(game, stage); if (why === 'canvas-0x0') refitIfCollapsed(game, stage); if (why === 'loop-stopped') game.loop.wake(); if (game && stageProblem()) showNow(); drawTimer = setTimeout(() => checkDraw(gen, 1), 1500); return; }
    drawPending = false; const card = loadingCard('Scene could not be drawn (' + why + ').'); card.classList.add('ioTownBlank');
    card.querySelector('.ioTownLoadingBar')?.remove();
    if (!card.querySelector('button')) card.append(el('button', {type: 'button', className: 'ioTownAct', textContent: 'Retry', onclick: () => { card.remove(); show(); }}));
    if ((venue || inside) && !card.querySelector('.ioTownCardReturn')) actionButton(card, 'Return to the streets of ' + view.place.name, async () => { await returnToStreets(); }).classList.add('ioTownCardReturn'); // P0: a way out that needs no canvas
  }

  const roleLabel54 = (p, ap) => FIG.on ? roleLabel(p, ap) : null; // lane #54
  function addPerson(s, p, cell, frame, look = null) {
    // Visible age from persistent age (appearance.js stages): elders grey and stoop a little; youths are smaller.
    // lane #46 / rc-58: guards and soldiers only (iso-painter ROLE, never a civilian) draw the approved knight when it loaded
    const kk = knightPd && ROLE(p) === 'guard' && p.id !== ctx.state?.actor?.id ? knightStrip(null, {res: 1}) : null;
    if (kk) { const key = 'knight2d-tile'; if (!s.textures.exists(key)) s.textures.addCanvas(key, kk.canvas); const sp = s.add.image(cell[0] * TILE + TILE / 2, cell[1] * TILE + TILE - 2, key).setOrigin(.5, 1).setDepth(cell[1] * TILE); sp.setCrop(0, 0, kk.frameWidth, kk.frameHeight); sp.setScale(TILE * 1.5 / kk.frameHeight); sp.setInteractive({hitArea: new PH.Geom.Rectangle(0, 0, kk.frameWidth, kk.frameHeight), hitAreaCallback: PH.Geom.Rectangle.Contains, useHandCursor: true}); return sp; }
    if (FIG.on) { // lane #54: no Kenney pixel people: framed knight bust / approved portrait / role chip
      const key = 'fig54:' + p.id + ':' + (portraitOf.get(p.id) ? 'p' : 'n') + (look ? ':l' : ''), H = TILE * 1.9;
      if (!s.textures.exists(key)) { const st = bakeFigureStrip(p, {res: 4, look, portrait: portraitOf.get(p.id) ?? null, w: 34, h: 46}), one = document.createElement('canvas'); one.width = st.frameWidth; one.height = st.frameHeight; one.getContext('2d').drawImage(st.canvas, 0, 0, st.frameWidth, st.frameHeight, 0, 0, st.frameWidth, st.frameHeight); s.textures.addCanvas(key, one); }
      const src = s.textures.get(key).getSourceImage(), sp = s.add.image(cell[0] * TILE + TILE / 2, cell[1] * TILE + TILE - 2, key).setOrigin(.5, 1).setDepth(cell[1] * TILE); sp.setScale(H / src.height);
      sp.setInteractive({hitArea: new PH.Geom.Rectangle(-4, -4, TILE + 8, TILE + 8), hitAreaCallback: PH.Geom.Rectangle.Contains, useHandCursor: true}); return sp; }
    const age = p.age ?? 30, elder = age >= 55, young = age < 18, t = tintFor(p.id), grey = c => elder ? Math.round(c * .55 + 0xb8 * .45) : c;
    const spr = s.add.sprite(cell[0] * TILE + TILE / 2, cell[1] * TILE + TILE - 2, 'dungeon', frame ?? frameFor(p)).setOrigin(.5, 1).setTint((grey(t >> 16 & 255) << 16) | (grey(t >> 8 & 255) << 8) | grey(t & 255)).setDepth(cell[1] * TILE);
    if (elder) spr.setScale(1, .94); else if (young) spr.setScale(age < 13 ? .72 : .86);
    spr.setInteractive({hitArea: new PH.Geom.Rectangle(-4, -4, TILE + 8, TILE + 8), hitAreaCallback: PH.Geom.Rectangle.Contains, useHandCursor: true});
    return spr;
  }
  // Text is drawn large and smoothed, then scaled into the pixel-art world, so it stays legible at any zoom.
  function label(s, x, y, text, wrap) {
    const t = s.add.text(x, y, text, {fontFamily: 'Georgia, serif', fontSize: '40px', color: '#fff4dc', stroke: '#1a120a', strokeThickness: 10, align: 'center', ...(wrap ? {wordWrap: {width: wrap * 4}} : {})}).setOrigin(.5, 0).setScale(.3).setDepth(1.5e5);
    return t;
  }
  function selectionMarker(s) {
    const g = s.add.graphics().setDepth(2e5);
    s.events.on('io-select', (sel, fromList) => {
      g.clear(); s.__follow = null; const obj = s.__objects?.get(sel.id); if (!obj) return;
      g.lineStyle(1.5, 0xffe08a, 1);
      if (obj.footprint) { const f = obj.footprint; g.setPosition(0, 0).strokeRect(f.tx * TILE - 1, f.ty * TILE - 1, f.tw * TILE + 2, f.th * TILE + 2); if (fromList) s.cameras.main.pan((f.tx + f.tw / 2) * TILE, (f.ty + f.th / 2) * TILE, 300); }
      else { const k = obj.displayHeight > 60 ? obj.displayHeight / 40 : 1; g.strokeEllipse(0, 0, 14 * k, 6 * k); s.__follow = obj; if (fromList) s.cameras.main.pan(obj.x, obj.y, 300); }
    });
    s.events.on('update', () => { if (s.__follow?.active) g.setPosition(s.__follow.x, s.__follow.y); });
  }

  // The town is drawn by the isometric renderer (iso-town.js); gameplay handlers stay here.
  let overrides = {}, baked = null, bakedBase = null; // bakedBase: the manifest; baked: its view for the current light set
  const isCoarse = () => matchMedia?.('(pointer: coarse)').matches || stage.clientWidth < 700;
  // Loading card: the settlement's name, kingdom and progress over a regional illustration, never a blank canvas.
  function loadingCard(text) {
    let card = stage.querySelector('.ioTownLoading');
    if (!card) {
      const st = styleFor(view.region), h = st.heraldry ?? {}, g = (st.ground?.[view.region.season] ?? st.ground?.summer ?? ['#6f8f44', '#7d9a4c']);
      card = el('div', {className: 'ioTownLoading'}, el('div', {className: 'ioTownLoadingCrest'}), el('h4', {textContent: view.place.name}), el('p', {className: 'ioTownLoadingKingdom', textContent: (view.public?.kingdom ?? view.region.name) + (h.motif ? ' \u00b7 ' + h.motif : '')}), el('p', {className: 'ioTownLoadingText'}), el('div', {className: 'ioTownLoadingBar'}, el('span')));
      card.style.background = `radial-gradient(ellipse at 50% 120%, ${g[1]}cc, transparent 60%), linear-gradient(160deg, ${g[0]}, #1d1a14 85%)`;
      card.querySelector('.ioTownLoadingCrest').style.background = `radial-gradient(circle at 50% 40%, ${h.charge ?? '#d8b24a'} 0 18%, ${h.field ?? '#5a1f1f'} 19% 100%)`;
      stage.append(card);
    }
    card.querySelector('.ioTownLoadingText').textContent = text;
    return card;
  }
  const loadingProgress = (done, total) => { const c = loadingCard('Drawing ' + view.place.name + ': ' + done + ' of ' + total + ' buildings and trees'); c.querySelector('.ioTownLoadingBar span').style.width = Math.round(100 * done / Math.max(1, total)) + '%'; };
  const clearLoading = () => stage.querySelector('.ioTownLoading')?.remove();
  function townEnvBase() { const coarse = isCoarse(); return {L: isoLayout(view, map), view, res: coarse ? 1 : 1.5, cache: isoCache, baked, abort: () => destroyed || (ctx.isCurrent && !ctx.isCurrent()), condition: view.access === 'remote' ? 'clear' : String(view.region.weather ?? 'clear')}; }
  function buildTown(s) {
    stageShape();
    const me = asFigure(ctx.state?.actor), v = view.viewer, coarse = isCoarse();
    const gl = game?.renderer?.gl, maxTex = gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : 4096;
    const L = isoLayout(view, map), groundScale = Math.min(coarse ? .42 : .6, (maxTex - 8) / L.width, (maxTex - 8) / L.height);
    const env = {PH, L, map, view, me: v.present && me ? me : null, present: view.people.filter(p => p.present && p.id !== me?.id && !p.schedule?.indoors), /* indoors people are inside their buildings */ encounter: v.present ? ex?.encounter : null,
      stage, select, cameraRig, weather, enterable: new Set(INSIDE), coarse, returnTo, chimneySmoke, hearthFire, walkPath, res: coarse ? 1 : 1.5, groundScale, memory: camMemory, cache: isoCache, overrides, baked,
      condition: view.access === 'remote' ? 'clear' : String(view.region.weather ?? 'clear'), // live weather elsewhere is intelligence
      onEncounterTap: () => { head.querySelector('.ioTownEncounter')?.scrollIntoView({block: 'nearest'}); head.querySelector('.ioTownEncounter button')?.focus(); }};
    if (FIG.on) env.figureArt = {bake: (p, o) => bakeFigureStrip(p, {...o, portrait: portraitOf.get(p.id) ?? null})}; // lane #54: iso-town figures: knight bust / approved portrait / role marker
    if (v.present && me && myLook) { env.appearance = myLook.ap; env.paperdoll = myLook.pd; env.appearanceKey = Object.values(myLook.ap.worn).map(x => x.type).join(',') || 'plain'; }
    if (knightPd) env.knightGuard = knightStrip;
    townEnv = env;
    const t0 = performance.now();
    try { buildIsoTown(s, env); keepToTheirPlaces(s, env); clearLoading(); afterReturn(env); globalThis.__ioLoadTrace && (globalThis.__ioLoadTrace.built = Math.round(performance.now() - started)); }
    catch (e) { // never leave an empty canvas: say so and offer a retry
      console.warn('settlement render', e);
      const card = loadingCard('This view could not be drawn (' + e.message + '). The settlement\'s details below still work.');
      if (!card.querySelector('button')) card.append(el('button', {type: 'button', textContent: 'Try drawing it again', onclick: () => { card.remove(); show(); }}));
    }
    globalThis.__ioSettlementPaintMs = Math.round(performance.now() - t0);
  }
  let townEnv = null;
  // Lane 39-QA: the arrival fade-in must never outlive its second. Seen after the Grand Library was left a second time:
  // the town scene's fade stayed at full black (the stage looked like a black canvas). A timer outside Phaser's own
  // clock clears a fade that is still running well after it should have ended.
  function guardFade(s) {
    setTimeout(() => { if (destroyed) return; const c = s.cameras?.main, f = c?.fadeEffect; if (f && (f.isRunning || f.alpha > 0) && s.scene.isActive()) { c.resetFX(); f.alpha = 0; } }, 1500); // resetFX alone leaves the overlay's alpha where it froze
  }
  // Stepping out of a building or venue: you stand at its door (iso-town.js) and it is selected again, so its panel
  // and "Go into" are where you left them; the camera keeps its remembered place (no pan).
  function afterReturn(env) {
    const id = env.returnTo; returnTo = null; if (!id || !env.me) return;
    const b = env.L.buildings.find(x => x.interactive && (x.id === id || (x.placeId && x.placeId === id))); if (b) select('building', b, false, {stay: true});
  }
  // People out of doors go where their day takes them (npc-schedule.js): the watch at the keep, the stable hand
  // in the yard, the queue at the market. The street walker is replaced by a short pacing beat in front of the
  // building their schedule names; anyone whose schedule names no building keeps the street walk.
  function keepToTheirPlaces(s, env) {
    const L = env.L, byId = new Map(map.buildings.map(b => [b.id, b])), free = ([x, y]) => x >= 0 && y >= 0 && x < map.cols && y < map.rows && !map.blocked[y]?.[x];
    for (const p of env.present) {
      const sc = p.schedule, spr = s.__objects?.get(p.id), b = sc && byId.get(sc.building);
      if (!spr?.__walk || !b || b.kind === 'market' || b.kind === 'well') continue; // the market's own stall walk already fits
      const k = (rng('beat:' + p.id + ':' + view.day)() * 3) | 0, spots = [[k - 1, 0], [k - 1, 1], [k + 1, 1], [k + 1, 0], [0, 2]].map(([dx, dy]) => [b.door[0] + dx, Math.min(map.rows - 1, b.door[1] + dy)]).filter(free);
      if (spots.length < 2) continue;
      const from = spr.__walk.cell?.() ?? spots[0], path = (walkPath(map, from, spots[0]) ?? [spots[0]]).concat([spots[1], spots[0]]);
      spr.__walk.stop();
      let i = 0, anim = null, stopped = false;
      const frames = on => { if (on && !anim) anim = s.time.addEvent({delay: 160, loop: true, callback: () => spr.active && spr.setFrame(String((+spr.frame.name + 1) % 4))}); if (!on && anim) { anim.remove(); anim = null; spr.setFrame('0'); } };
      const step = () => {
        if (stopped || !spr.active) return frames(false);
        if (i >= path.length - 1) { frames(false); i = path.length - 3 < 0 ? 0 : path.length - 3; return void s.time.delayedCall(2500 + rng('rest:' + p.id)() * 4000, step); } // pause, then pace the beat again
        const [x, y] = L.toWorld(path[i + 1][0] + .5, path[i + 1][1] + .5); spr.setFlipX(x < spr.x); frames(true);
        s.tweens.add({targets: spr, x, y, duration: 900, onUpdate: () => spr.setDepth(spr.y), onComplete: () => { i++; step(); }});
      };
      spr.__walk = {stop() { stopped = true; frames(false); }, pause() {}, resume() {}, cell: () => path[Math.min(i, path.length - 1)]};
      step();
    }
  }
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  const weatherKind = () => { const w = String(view.region.weather ?? '') + ' ' + String(view.region.season ?? ''); return /snow|blizzard|winter/i.test(w) ? 'snow' : /rain|storm|wet/i.test(w) ? 'rain' : null; };

  // A painted room (interior-art.js): the same light as the town outside, the real occupants at the places their
  // role gives them (the lord on the dais, the council at the table, guards at the walls), names under each figure,
  // and a lit doorway out. Every person is a hit target that opens their card; the doorway leaves.
  // Backdrop mode: until #9's figure art arrives, each present person is a framed portrait card standing on the
  // backdrop's floor (scaled by depth, with a contact shadow), using their approved portrait or, failing that, their
  // procedural one. Same click target as the figures; the name shows on hover or tap.
  function medallions(s, W, H, occupants) {
    const SLOTS = [[.5, .72], [.35, .78], [.65, .78], [.22, .86], [.78, .86], [.42, .92], [.58, .92], [.12, .94], [.88, .94], [.3, .70], [.7, .70], [.5, .97]];
    occupants.slice(0, SLOTS.length).forEach((o, i) => {
      const [u, v] = SLOTS[i], x = u * W, y = v * H, ch = H * (.17 + (v - .7) * .55), cw = ch * .78;
      faceImage(o).then(img => {
        if (!s.sys?.isActive()) return;
        const k = 'medal:' + o.id + ':' + Math.round(ch), c = document.createElement('canvas'), q = 2; c.width = Math.ceil(cw * q); c.height = Math.ceil(ch * q);
        const g = c.getContext('2d'), b = 5 * q;
        g.fillStyle = '#16181c'; g.fillRect(0, 0, c.width, c.height); // weathered iron frame
        if (img) { const r = Math.max((c.width - 2 * b) / img.naturalWidth, (c.height - 2 * b) / img.naturalHeight), dw = img.naturalWidth * r, dh = img.naturalHeight * r;
          g.save(); g.beginPath(); g.rect(b, b, c.width - 2 * b, c.height - 2 * b); g.clip(); g.drawImage(img, (c.width - dw) / 2, b - (dh - (c.height - 2 * b)) * .15, dw, dh); g.restore(); }
        g.strokeStyle = '#9c7f45'; g.lineWidth = 1.5 * q; g.strokeRect(b - q, b - q, c.width - 2 * b + 2 * q, c.height - 2 * b + 2 * q); // antique-gold fillet
        if (s.textures.exists(k)) s.textures.remove(k); s.textures.addCanvas(k, c);
        s.add.ellipse(x + 4, y + 2, cw * 1.05, cw * .22, 0x050608, .55).setDepth(y - 1);
        const card = s.add.image(x, y, k).setOrigin(.5, 1).setScale(1 / q).setDepth(y + 10);
        const tag = s.add.text(x, y + 6, o.name + (isCoarse() ? '\n' + (o.role ?? o.occupation ?? '') : ''), {fontFamily: 'Georgia, serif', fontSize: '22px', color: '#f6ead0', align: 'center', backgroundColor: 'rgba(14,12,10,.8)', padding: {x: 8, y: 3}}).setOrigin(.5, 0).setDepth(9e5).setVisible(false);
        card.setInteractive({useHandCursor: true}); card.on('pointerover', () => tag.setVisible(true)); card.on('pointerout', () => tag.setVisible(false));
        card.on('pointerup', () => { tag.setVisible(true); select('patron', o); });
        s.__objects.set(o.id, card);
      });
    });
  }
  function buildPaintedInterior(s) {
    s.__objects = new Map(); s.__follow = null; s.cameras.main.setBackgroundColor('#0c0a08');
    const lib = paintedVenue(), iv = lib ? {building: {id: venue.id, kind: venue.type, name: venue.name}, occupants: patronsHere().map(c => ({...c, role: c.id === view.tavern?.keeper?.id || c.schedule?.calling === 'innkeeper' ? view.tavern?.keeper?.role ?? 'Innkeeper' : c.occupation ?? c.role}))} : insideView, goOut = lib ? () => select('exit', {id: 'exit'}) : leaveBuilding, phase = view.life?.phase ?? 'morning', weather = String(view.region.weather ?? 'clear'), res = isCoarse() ? 1 : 1.5;
    const pd = myLook?.pd ?? [...looks.values()].find(x => x?.pd)?.pd, room = paintRoom(iv.building.kind, {style: styleFor(view.region), phase, weather, seed: view.place.id + ':' + iv.building.id, res, arms: iv.arms, drawArms: pd?.drawArms});
    const W = room.width, H = room.height, key = 'room:' + view.place.id + ':' + iv.building.id + ':' + room.light;
    for (const [k, c] of [[key + ':bg', room.background], [key + ':fg', room.foreground]]) { if (s.textures.exists(k)) s.textures.remove(k); s.textures.addCanvas(k, c); }
    s.add.image(0, 0, key + ':bg').setOrigin(0).setScale(1 / res).setDepth(0);
    let fgImage = null; const drawn = []; // the drawn-room people and labels, replaced in backdrop mode
    backdropFor(view, iv.building.kind).then(pick => { // the approved backdrop replaces the drawn room once loaded
      const url = pick?.srcset?.at(-1)?.url ?? pick?.src; if (!url || !s.sys?.isActive()) return;
      const bk = 'backdrop:' + pick.id, show = () => {
        if (!s.sys?.isActive()) return;
        const img = s.add.image(W / 2, H / 2, bk).setDepth(1), sc = Math.max(W / img.width, H / img.height); img.setScale(sc);
        for (let i = 0; i < 8; i++) s.add.rectangle(0, H * (.62 + i * .0475), W, H * .0475 + 1, 0x07080b, .05 + i * .045).setOrigin(0).setDepth(2); // soft floor shade keeps the people readable
        fgImage?.setVisible(false); drawn.forEach(o => o.setVisible(false)); s.__backdrop = true;
        medallions(s, W, H, occupants);
        const out = s.add.text(18, H - 18, '\u2190 Leave the ' + iv.building.name.toLowerCase().replace(/^the /, ''), {fontFamily: 'Georgia, serif', fontSize: '26px', color: '#fff3d6', backgroundColor: 'rgba(24,16,8,.8)', padding: {x: 12, y: 6}}).setOrigin(0, 1).setDepth(9e5).setInteractive({useHandCursor: true}).on('pointerup', () => leaveBuilding());
        s.__objects.get('exit')?.setPosition(out.x, out.y - out.height).setSize(out.width, out.height);
        s.add.text(16, 14, 'Backdrop illustration \u00b7 the people here are live', {fontFamily: 'Georgia, serif', fontSize: '22px', color: '#e9dcc0', backgroundColor: 'rgba(10,9,8,.6)', padding: {x: 8, y: 4}}).setDepth(9e5);
      };
      if (s.textures.exists(bk)) return show();
      s.load.image(bk, url); s.load.once('complete', show); s.load.start();
    }).catch(() => {});
    const occupants = iv.occupants.slice(0, 12), placed = assignSpots(room, occupants), me = asFigure(ctx.state?.actor);
    const figure = (p, h, self = false) => { // one standing frame, drawn at the size its depth needs
      const look = self ? myLook : looks.get(p.id), c = document.createElement('canvas'), k = 'room-fig:' + p.id + ':' + Math.round(h);
      if (FIG.on) { // lane #54: knight art / approved portrait / role marker: never drawFigure, never the pixel walker
        c.width = Math.ceil(h * .8 * res); c.height = Math.ceil(h * res); drawFigureArt(c.getContext('2d'), p, {x: 0, y: 0, w: c.width, h: c.height, shownH: h, look: look?.ap ?? null, portrait: portraitOf.get(p.id) ?? null, label: self ? p.name : roleLabel54(p, look?.ap)});
        if (s.textures.exists(k)) s.textures.remove(k); s.textures.addCanvas(k, c); return k; }
      if (look?.pd?.drawFigure && look.ap) { const sc = h / 112 * res; c.width = Math.ceil(110 * sc); c.height = Math.ceil(132 * sc); look.pd.drawFigure(c.getContext('2d'), look.ap, {anim: 'idle', t: 0, x: c.width / 2, y: c.height - 6 * sc, scale: sc, facing: self ? 1 : -1}); }
      else { const f = paintFigure({...p, professions: p.professions ?? []}, L0, {res: h / 40 * res, self}); c.width = f.frameWidth; c.height = f.frameHeight; c.getContext('2d').drawImage(f.canvas, 0, 0, f.frameWidth, f.frameHeight, 0, 0, f.frameWidth, f.frameHeight); }
      if (s.textures.exists(k)) s.textures.remove(k); s.textures.addCanvas(k, c); return k;
    };
    const L0 = FIG.on ? null : styleFor(view.region);
    placed.forEach(({id, at}, i) => {
      const o = occupants.find(x => x.id === id), h = figureHeightAt(at[1]);
      drawn.push(s.add.ellipse(at[0] + 6, at[1], h * .42, h * .1, 0x06080c, .5).setDepth(at[1] - 1)); // contact shadow
      const spr = s.add.image(at[0], at[1], figure(o, h)).setOrigin(.5, 1).setScale(1 / res).setDepth(at[1]);
      spr.setInteractive({useHandCursor: true}); spr.on('pointerup', () => select('patron', o)); s.__objects.set(o.id, spr);
      s.tweens.add({targets: spr, scaleY: spr.scaleY * 1.008, duration: 1600 + (i % 4) * 230, yoyo: true, repeat: -1, delay: i * 150}); // breathing
      const crest = FIG.on && figureKind(o, {look: looks.get(o.id)?.ap ?? null, portrait: portraitOf.get(o.id) ?? null}) === 'marker'; // a crest already says the role
      const tag = s.add.text(at[0], at[1] + 6, crest ? o.name : o.name + '\n' + (o.role ?? o.occupation ?? ''), {fontFamily: 'Georgia, serif', fontSize: crest ? isCoarse() || innerWidth < 700 ? '46px' : '36px' : '30px', color: '#f6ead0', align: 'center', backgroundColor: 'rgba(14,12,10,.72)', padding: {x: 10, y: 4}}).setOrigin(.5, 0).setScale(.5).setDepth(9e5).setResolution(2);
      tag.setInteractive({useHandCursor: true}); tag.on('pointerup', () => select('patron', o)); drawn.push(spr, tag);
    });
    fgImage = s.add.image(0, 0, key + ':fg').setOrigin(0).setScale(1 / res).setDepth(H - 120); // the table's near edge, stall partitions, pews
    if (me) { const at = [isCoarse() ? 345 : 210, H - 40] /* a phone shows the middle of the room only */, h = figureHeightAt(at[1]); drawn.push(s.add.ellipse(at[0] + 6, at[1], h * .42, h * .1, 0x06080c, .5).setDepth(at[1] - 1), s.add.image(at[0], at[1], figure(me, h, true)).setOrigin(.5, 1).setScale(1 / res).setDepth(at[1])); }
    const ex = room.exit, exit = s.add.zone(ex.x, ex.y, ex.w, ex.h).setOrigin(0).setInteractive({useHandCursor: true}); 
    s.__objects.set('exit', exit); exit.on('pointerup', () => goOut());
    drawn[drawn.length] = s.add.text(ex.x + ex.w / 2 + 30, ex.y - 8, '\u2190 ' + ex.label, {fontFamily: 'Georgia, serif', fontSize: '30px', color: '#fff3d6', backgroundColor: 'rgba(24,16,8,.78)', padding: {x: 12, y: 6}}).setOrigin(.3, 1).setScale(.55).setDepth(9e5).setResolution(2).setInteractive({useHandCursor: true}).on('pointerup', () => goOut());
    if (!occupants.length) { const next = iv.expected?.[0]; s.add.text(W / 2 - (isCoarse() ? 40 : 0), H * .56, lib ? (venue.type === 'library' ? 'No one else is reading at this hour. The shelves are open to you.' : view.tavern && !view.tavern.open ? view.tavern.closedReason ?? 'The tavern is closed at this hour.' : 'The benches are empty at this hour.') : next ? 'Nobody is here at this hour. ' + next.name + ' is usually here in the ' + next.phase.toLowerCase() + '.' : 'Nobody is here at this hour.', {fontFamily: 'Georgia, serif', fontSize: '30px', color: '#f6ead0', backgroundColor: 'rgba(14,12,10,.7)', padding: {x: 14, y: 6}, align: 'center', wordWrap: {width: (isCoarse() ? 560 : 900) / (isCoarse() ? .85 : .6)}}).setOrigin(.5).setScale(isCoarse() ? .85 : .6).setDepth(9e5).setResolution(2); }
    const fitZoom = () => Math.min(s.scale.width / W, s.scale.height / H), fill = () => Math.max(s.scale.width / W, s.scale.height / H);
    const rig = cameraRig(s, stage, {width: W, height: H, minZoom: fitZoom});
    const frame = () => { rig.cam.setZoom(isCoarse() ? Math.min(fill(), fitZoom() * 1.7) : fitZoom()); rig.cam.centerOn(W / 2 - (isCoarse() ? 40 : 0), H / 2); };
    stageShape(W + ' / ' + H * (isCoarse() ? 1.7 : 1)); frame(); refitOnResize(s, frame);
    selectionMarker(s);
    s.cameras.main.fadeIn(420, 0, 0, 0);
    renderInteriorPanel();
  }
  // Lane 57: an interior is framed to the game's size; when the stage grows or shrinks afterwards the room is framed again
  // (the zoom stayed at the small stage's fit and the room sat in the top-left corner).
  // A painted room gives the picture its own shape, so no empty band is left above or below it; every other view keeps the usual height.
  function stageShape(ratio = '') { stage.style.aspectRatio = ratio; stage.style.height = ratio ? 'auto' : ''; stage.style.maxHeight = ratio ? '76vh' : ''; }
  function refitOnResize(s, frame) { const on = () => { if (s.sys?.isActive()) frame(); }; s.scale.on('resize', on); s.events.once('shutdown', () => s.scale.off('resize', on)); s.events.once('wake', on); s.__frame = frame; }
  function paintedVenue() { return venue?.type === 'tavern' || venue?.type === 'library' && !libView?.grand; }
  function buildInterior(s) {
    if (paintedVenue()) return buildPaintedInterior(s);
    if (!venue && insideView && PAINTED.has(insideView.building.kind) && ROOM_KINDS.includes(insideView.building.kind)) return buildPaintedInterior(s);
    stageShape();
    s.__objects = new Map(); s.__follow = null; s.cameras.main.setBackgroundColor('#1b130d');
    const W = room.cols * TILE, H = room.rows * TILE;
    const layer = data => { const m = s.make.tilemap({data, tileWidth: TILE, tileHeight: TILE}); return m.createLayer(0, m.addTilesetImage('dungeon', 'dungeon', TILE, TILE), 0, 0); };
    layer(room.floor); layer(room.deco);
    if (room.hearth) hearthFire(s, room.hearth[0] * TILE + 8, room.hearth[1] * TILE + 12);
    const patrons = insideView ? insideView.occupants : patronsHere();
    // People whose calling belongs here take the working stations (the smith at the anvil, the priest at the
    // altar); everyone else sits or stands at the room's seats.
    const stations = [...(room.stations ?? [])], seats = room.seats.slice(), who = WHO[room.kind];
    patrons.forEach((c, i) => {
      const working = who && room.kind !== 'house' && who.test(c.calling ?? (c.professions ?? []).join(' ')) && stations.length;
      const seat = working ? stations.shift() : seats.length ? seats.shift() : room.seats[i % room.seats.length], spr = addPerson(s, c, seat); s.__objects.set(c.id, spr);
      spr.on('pointerup', () => select('patron', c));
      s.tweens.add({targets: spr, y: spr.y - 1, duration: 500 + (i % 5) * 90, yoyo: true, repeat: -1, delay: i * 70});
    });
    if (room.zones) { // the Grand Library: name each room; tapping a room opens its part of the panel
      for (const z of room.zones) {
        label(s, (z.x + z.w / 2) * TILE, (z.y + .2) * TILE, z.label, z.w * TILE);
        const zone = s.add.zone(z.x * TILE, (z.y + 1) * TILE, z.w * TILE, (z.h - 1) * TILE).setOrigin(0).setInteractive({useHandCursor: true}).setDepth(-1);
        zone.on('pointerup', () => libUi?.openRoom(panel, z.id));
      }
      const scholars = libView?.rooms?.scholars?.scholars ?? [], desk = room.roomSeats.scriptorium, spare = room.roomSeats.reading.slice(patrons.length);
      scholars.slice(0, desk.length + spare.length).forEach((sch, i) => {
        const seat = i < desk.length ? desk[i] : spare[i - desk.length], spr = addPerson(s, {id: sch.id, name: sch.name, professions: ['scholar']}, seat);
        s.__objects.set(sch.id, spr); spr.on('pointerup', () => libUi?.openRoom(panel, 'scholars'));
      });
      if (libView?.keeper?.inResidence) { const k = addPerson(s, {id: 'rowan', name: libView.keeper.name, professions: ['scholar']}, room.roomSeats.archive[0]); k.on('pointerup', () => libUi?.openRoom(panel, 'archive')); label(s, k.x, k.y + 2, 'The Keeper', 3 * TILE); }
    }
    const closedNote = venue?.type === 'tavern' && view.tavern && !view.tavern.open ? view.tavern.closedReason : null;
    if (!patrons.length && !room.zones) label(s, W / 2, H / 2 - 6, closedNote ?? (insideView?.building.kind === 'house' ? 'Nobody is at home.' : 'The room is quiet. Nobody you could speak with is here.'), W - 40);
    if (insideView) label(s, W / 2, 2.1 * TILE, insideView.building.name, W - 2 * TILE);
    const me = asFigure(ctx.state?.actor);
    if (me) { const a = addPerson(s, me, room.door, frameFor(me), myLook?.ap ?? null).clearTint(); s.tweens.add({targets: a, y: a.y - 3 * TILE, duration: 700}); }
    const exit = s.add.zone(room.door[0] * TILE - 8, room.door[1] * TILE, TILE * 2, TILE).setOrigin(0).setInteractive({useHandCursor: true}); exit.footprint = {tx: room.door[0], ty: room.door[1], tw: 1, th: 1};
    s.__objects.set('exit', exit); exit.on('pointerup', () => select('exit', {id: 'exit'}));
    const fitZoom = () => Math.min(s.scale.width / W, s.scale.height / H);
    const rig = cameraRig(s, stage, {width: W, height: H, minZoom: fitZoom});
    const frame = () => { rig.cam.setZoom(fitZoom()); rig.cam.centerOn(W / 2, H / 2); };
    frame(); refitOnResize(s, frame);
    selectionMarker(s);
    s.cameras.main.fadeIn(320, 0, 0, 0);
    renderInteriorPanel();
  }
  // Tavern patrons: the company the exploration system seats there, and anyone whose day brings them to the inn.
  function patronsHere() {
    const out = [...(ex?.contacts ?? [])], seen = new Set(out.map(c => c.id));
    for (const p of view.people) if (p.present && venue && p.schedule?.building === venue.id && !seen.has(p.id)) { seen.add(p.id); out.push(p); }
    return out;
  }
  // Who is inside, as people: portrait, name, what they are known as and doing. An empty room says when its people
  // come and where the town's people are now, with a way to go there (settlement-interiors.js expected/elsewhere).
  function personRow(o, sub, onclick, label) {
    const why = talkBlocked(o);
    const row = el('div', {className: 'ioTownWhoRow'}), pic = el('span', {className: 'ioTownWhoPic'}); pic.innerHTML = portraitSVG(o.id, {professions: o.professions, age: o.age ?? 35, name: o.name, size: 48}); realFace(pic, o.id, 48);
    row.append(pic, el('span', {className: 'ioTownWhoText'}, el('strong', {textContent: o.name}), el('span', {textContent: sub})));
    if (onclick && why) { row.querySelector('.ioTownWhoText').onclick = onclick; row.querySelector('.ioTownWhoText').style.cursor = 'pointer'; disabledAction(row, label, why); }
    else if (onclick) row.append(el('button', {type: 'button', className: 'ioTownAct', textContent: label, onclick}));
    return row;
  }
  function renderInsidePanel() {
    const iv = insideView;
    panel.replaceChildren(el('h4', {textContent: 'Inside the ' + iv.building.name.toLowerCase().replace(/^the /, '') + ' \u00b7 ' + (iv.life?.label ?? 'Now')}));
    if (iv.occupants.length) for (const o of iv.occupants.slice(0, 10)) panel.append(personRow(o, [o.role ?? o.occupation, o.activity].filter(Boolean).join(' \u00b7 '), () => select('patron', o), 'Speak with ' + shortName(o.name)));
    else {
      const card = el('div', {className: 'ioTownEmpty ioCard'}, el('p', {className: 'ioTownLife', textContent: 'Nobody is in the ' + iv.building.name.toLowerCase() + ' at this hour.'}));
      if (iv.expected?.length) { card.append(el('p', {className: 'ioNote', textContent: 'Who comes here, and when (a game hour is about two and a half minutes):'}));
        for (const e of iv.expected) card.append(personRow(e, (e.occupation ? e.occupation + ' \u00b7 ' : '') + e.activity + ' \u00b7 ' + e.phase.toLowerCase() + ', in about ' + e.inHours + (e.inHours === 1 ? ' hour' : ' hours'))); }
      else card.append(el('p', {className: 'ioNote', textContent: 'Nobody\u2019s day brings them here at present: no one in ' + view.place.name + ' works or serves in this building.'}));
      if (iv.elsewhere?.length) { card.append(el('p', {className: 'ioNote', textContent: 'Where people are now:'}));
        for (const e of iv.elsewhere) { const b = e.building && map.buildings.find(x => x.id === e.building), canEnter = b && INSIDE.includes(e.at);
          card.append(personRow(e, (e.occupation ? e.occupation + ' \u00b7 ' : '') + e.activity, canEnter ? async () => { inside = null; insideView = null; await enterBuilding({id: b.id, kind: e.at, name: b.name}); } : async () => { await leaveBuilding(); select('person', view.people.find(p => p.id === e.id) ?? e, true); }, canEnter ? 'Go to the ' + b.name.toLowerCase() : 'Find them outside')); } }
      panel.append(card);
    }
    for (const a of iv.actions) actionButton(panel, a.label, () => api(a.route, a.body));
    if (iv.encounter) {
      const enc = iv.encounter, card = el('div', {className: 'ioCard'});
      const sched = enc.schedule.open
        ? ('Open \u00b7 ' + enc.schedule.hoursLabel + (enc.duty.keeper ? ' \u00b7 On duty: ' + enc.duty.keeper.name + ' (' + enc.duty.keeper.role + ')' : ''))
        : (enc.schedule.closedReason ?? ('Closed \u00b7 Open ' + enc.schedule.hoursLabel));
      card.append(el('p', {className: 'ioNote', textContent: sched}));
      if (enc.story?.text) card.append(el('p', {className: 'ioNote', textContent: enc.story.sourceLabel + ': ' + enc.story.text}));
      for (const e of enc.encounters ?? []) {
        if (e.claimed) card.append(el('p', {className: 'ioNote', textContent: 'Settled for today.'}));
        else if (e.prerequisite) disabledAction(card, e.label, e.prerequisite);
        else actionButton(card, e.label, () => api('/location-encounter', {place: iv.place.id, building: iv.building.id, kind: iv.building.kind, encounterId: e.id}));
      }
      panel.append(card);
    }
    if (iv.almsGiven) panel.append(el('p', {className: 'ioNote', textContent: 'You have given alms here today.'}));
    if (iv.page) panel.append(nav(iv.page[0], iv.page[1]));
    panel.append(el('p', {className: 'ioNote', textContent: iv.note}));
    panel.append(el('button', {type: 'button', className: 'ioTownAct', textContent: 'Step back out into ' + view.place.name, onclick: () => leaveBuilding()}));
  }
  function renderInteriorPanel() {
    if (insideView) return renderInsidePanel();
    if (!venue) return;
    panel.replaceChildren(el('h4', {textContent: 'Inside ' + venue.name + (view.life?.label ? ' \u00b7 ' + view.life.label : '')}));
    if (venue.type === 'tavern') {
      const tv = view.tavern;
      const open = !tv || tv.open !== false;
      const hours = tv?.hoursLabel ?? '06:00\u201323:00';
      panel.append(el('p', {className: 'ioNote', textContent: open ? ('Open \u00b7 Hours ' + hours + (tv?.keeper ? ' \u00b7 On duty: ' + tv.keeper.name + ' (' + tv.keeper.role + ')' : '')) : (tv.closedReason ?? ('Closed for the night (open ' + hours + ').'))}));
      if (open) {
        const patrons = patronsHere();
        const keeperId = tv?.keeper?.id ?? null;
        const ordered = [...patrons].sort((a, b) => Number(b.id === keeperId) - Number(a.id === keeperId));
        for (const o of ordered.slice(0, 10)) {
          const isKeeper = o.id === keeperId || o.schedule?.calling === 'innkeeper';
          const role = isKeeper ? (tv?.keeper?.role ?? 'Innkeeper') : (o.occupation ?? 'Patron');
          const sub = [role, o.schedule?.activity].filter(Boolean).join(' \u00b7 ');
          panel.append(personRow(o, sub, () => select('patron', o), isKeeper ? 'Speak / rumors (' + shortName(o.name) + ')' : 'Speak with ' + shortName(o.name)));
        }
        actionButton(panel, 'Buy a meal & ale (3 gold)', () => api('/venue', {action: 'meal'}));
        actionButton(panel, 'Take a room for the night (5 gold)', () => api('/venue', {action: 'lodging'}));
        if (tv?.lateNight?.active) {
          panel.append(el('h5', {textContent: 'Late-Night Company (' + tv.lateNight.windowLabel + ')'}));
          if (tv.lateNight.quiet) {
            panel.append(el('p', {className: 'ioNote', textContent: 'A quiet late night by the hearth \u2014 only the innkeeper is about.'}));
          } else {
            for (const lp of tv.lateNight.patrons) {
              const card = el('div', {className: 'ioCard'});
              card.append(el('strong', {textContent: lp.name + ' \u00b7 ' + lp.role}));
              card.append(el('p', {className: 'ioNote', textContent: lp.story.sourceLabel + ': ' + lp.story.text}));
              if (lp.offer.claimed) card.append(el('p', {className: 'ioNote', textContent: 'Settled for tonight.'}));
              else if (lp.offer.prerequisite) disabledAction(card, lp.offer.label, lp.offer.prerequisite);
              else actionButton(card, lp.offer.label, () => api('/tavern-midnight', {patronId: lp.id, action: lp.offer.kind}));
              if (lp.offer.kind !== 'story' && lp.talkAllowed) {
                actionButton(card, 'Buy a round & hear midnight story (2 gold)', () => api('/tavern-midnight', {patronId: lp.id, action: 'story'}));
              }
              panel.append(card);
            }
          }
        }
        panel.append(nav('Recruit & muster (Military)', 'Military'));
      } else {
        const whyClosed = tv.closedReason ?? ('Closed until 06:00 (open ' + hours + ').');
        disabledAction(panel, 'Buy a meal & ale (3 gold)', whyClosed);
        disabledAction(panel, 'Take a room for the night (5 gold)', whyClosed);
      }
    }
    else if (libView?.grand) { // the Grand Library of Nicholi De'mon: rooms, catalogue, scriptorium, archive, scholars (library-ui.js)
      const host = el('div'); panel.append(host);
      import('/library-ui.js?v=1').then(m => { libUi = m; return m.renderLibraryPanel(host, {api, el, actionButton, flash, nav, venue, placeName: view.place.name, view: libView}); }).catch(e => host.append(el('p', {className: 'ioTownError', textContent: 'The library\u2019s catalogue could not be opened: ' + e.message})));
    }
    else { actionButton(panel, 'Research in the stacks (2 gold)', () => api('/venue', {action: 'research'})); panel.append(nav('Patronage and scholars (Guilds)', 'Guilds & contracts')); }
    actionButton(panel, 'Step back out into ' + view.place.name, () => { returnTo = venue?.id ?? null; return api('/personal-travel', {destination: view.place.id}); });
  }

  async function initGame() {
    const Phaser = PH = await loadPhaser();
    // Approved Merlin art for this kingdom replaces engine painting by asset key (no per-file code).
    overrides = await fetch('/assets/overrides.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
    class Boot extends Phaser.Scene { constructor() { super('boot'); } preload() { loadSheets(this, {town: SHEETS.town, dungeon: SHEETS.dungeon}); for (const [id, o] of Object.entries(overrides)) if (id.split(':')[1] === view.region.name) this.load.image('ov:' + id, o.url); if (baked && !venue) for (const sp of bakedNeeds(baked, isoLayout(view, map), view.access === 'remote' ? 'clear' : String(view.region.weather ?? 'clear'))) { const mob = isCoarse(); if (!this.textures.exists(bakedTextureKey(sp, mob))) this.load.image(bakedTextureKey(sp, mob), bakedUrl(baked, sp, mob)); if (sp.shadow && !this.textures.exists(bakedShadowKey(sp))) this.load.image(bakedShadowKey(sp), bakedShadowUrl(baked, sp)); } if (baked && !venue) { const L0 = isoLayout(view, map), g = bakedGround(baked, L0, view.place.id, L0.season, view.access === 'remote' ? 'clear' : String(view.region.weather ?? 'clear')), mob = isCoarse(); if (g && !this.textures.exists(bakedGroundKey(g, mob))) this.load.image(bakedGroundKey(g, mob), bakedGroundUrl(baked, g, mob)); const tl = bakedTiles(baked, L0.style.kingdom, L0.season, view.access === 'remote' ? 'clear' : String(view.region.weather ?? 'clear')); if (tl) for (const kd of TILE_KINDS) if (!this.textures.exists(bakedTileKey(tl, kd))) this.load.image(bakedTileKey(tl, kd), bakedTileUrl(tl, kd)); } } create() { this.scene.start(mode()); } }
    class Town extends Phaser.Scene { constructor() { super('town'); } create() { buildTown(this); guardFade(this); } }
    class Interior extends Phaser.Scene { constructor() { super('interior'); } create() { buildInterior(this); guardFade(this); } }
    game = await createGame(stage, [Boot, Town, Interior]);
    globalThis.__ioPhaserGame = game; // test and diagnostics hook, like __ioAtlasMap
    metrics(game, started);
  }

  tr('mount');
  try { await load(); tr('fetched'); } catch (e) { panel.textContent = 'This settlement cannot be shown: ' + e.message; throw e; }
  if (ctx.isCurrent && !ctx.isCurrent()) { destroyed = true; root.remove(); return self; }
  // Paint the town's art in time slices before the scene starts (controls stay responsive; nearest first).
  bakedBase = await loadBaked(view.region?.name); // lazy: only settlements of a kit kingdom fetch it
  // round 5: the server's hour and weather pick one baked light set (day, evening, night, overcast); only that set loads
  baked = bakedBase ? bakedLightView(bakedBase, lightSetNow()) : null;
  if (!venue) { try { const t = performance.now(); loadingCard('Drawing ' + view.place.name + '\u2026'); await prepaintTown(townEnvBase(), loadingProgress); globalThis.__ioSettlementPrepaintMs = Math.round(performance.now() - t); } catch (e) { console.warn('prepaint', e); } }
  tr('prepainted');
  if (destroyed || (ctx.isCurrent && !ctx.isCurrent())) { destroyed = true; root.remove(); return self; }
  try { await initGame(); tr('game'); }
  catch (e) { stage.remove(); head.after(el('p', {className: 'ioNote', textContent: 'Graphics are unavailable on this device, so the settlement is listed below instead.'})); globalThis.__ioSettlementMetrics = {renderer: 'fallback'}; console.warn('settlement renderer unavailable', e); }
  if (destroyed) self.destroy();
  return self;
}
