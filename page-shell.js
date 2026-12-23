// Cinematic page shell (lane #64). Behind IRON_OATH_CINEMATIC_SHELL (server env; only an exact "1" turns it on, served
// by GET /shell-flags). nav-shell.js imports this module only when the flag is on, so with the flag off nothing here is
// loaded, no class is added, no style is injected and no element is created.
//
// What it does (presentation only; it never calls a gameplay action and never changes what a page builder renders):
// - A hero strip at the top of every <section data-page> (except the atlas and Current settlement, which already have
//   their own art): an ArtFrame banner (art-frame.js) holding approved cinematic art from the public catalogue
//   (cinematic-ui.js): a section-appropriate approved scene where one exists, else the picture of the character's
//   current settlement, else a dark heraldic gradient with the player's house arms. ~22vh desktop, ~16vh phone.
// - Desktop (>=1100px): a two-column layout. A context column (portrait card, where, day, purse, quick links) fills
//   the space that was dead to the right of the page. Phone: one column, unchanged order.
// - Type and surfaces: parchment/steel tones of the atlas cards, headings with a thin heraldic rule, buttons in the
//   atlas button style. Rules use :where() so any component's own class styling still wins.
// - Phone tap targets: >=44px controls and >=14px text on the atlas controls, the Notifications and Sign-in &
//   security sheets and the navigation (top bar, breadcrumb, bottom bar, section sheet, account menu).
//   Gravity's wardrobe/paper-doll/inspect surfaces are deliberately not touched.
// Every CSS rule is scoped under body.ioCine, so the stylesheet is inert unless this module added that class.

export const FLAG_ENV = 'IRON_OATH_CINEMATIC_SHELL';
export const shellFlagOn = env => env?.[FLAG_ENV] === '1';

// Pages that already carry their own approved art (the atlas; the settlement view's cinematic header).
export const HERO_SKIP = new Set(['Map', 'Daily life']);

// Section-appropriate approved scenes. Only venues/terrains the approved library actually holds are named; a lookup
// that finds nothing falls through to the current settlement's picture, then to the heraldic fallback.
const FORGE = {venue: 'forge'}, CAMP = {venue: 'camp'}, COUNCIL = {venue: 'council'}, TAVERN = {venue: 'tavern'};
export const SECTION_SCENE = Object.freeze({
  'Health & gear': FORGE, Training: FORGE, Professions: FORGE, 'Work and companions': FORGE, 'Guilds & contracts': FORGE, 'Family settlements and workshops': FORGE,
  Military: CAMP, Campaigns: CAMP, Service: CAMP,
  Court: COUNCIL, 'Succession and councils': COUNCIL, Governance: COUNCIL, Realm: COUNCIL, 'Faith & council': COUNCIL, Fealty: COUNCIL,
  'Feudal obligations': COUNCIL, 'War and peace': COUNCIL, 'Household and works': COUNCIL, 'Rebellions and loyalists': COUNCIL, 'Intelligence and household': COUNCIL, 'House ambitions': COUNCIL,
  'Feasts and hospitality': TAVERN, 'People of the realm': TAVERN, 'Dynastic marriage': TAVERN,
  Conservation: {landscape: 'forest'},
});
const KINGDOMS = ['Yamamah', 'Ashford', 'Northreach', 'Valewood', 'Dunmere', 'Westmark']; // = cinematic-ui.js CINE_KINGDOMS

// The hero picture for a page, from the approved public catalogue only (`art` is cinematic-ui.js loadCinematic()).
// null means "no approved picture": the caller shows the heraldic fallback, never other art.
export function heroArtFor(art, page, {place = null, region = null} = {}) {
  if (!art || HERO_SKIP.has(page)) return null;
  const kingdom = KINGDOMS.includes(region?.name) ? region.name : undefined, season = region?.season ?? undefined;
  const scene = SECTION_SCENE[page];
  let pick = null;
  if (scene?.venue) pick = art.dialogue({venue: scene.venue, placeId: place?.id, kingdom, season});
  else if (scene?.landscape) pick = art.landscape({regionId: region?.id, kingdom, terrain: scene.landscape, season});
  if (!pick && place?.id) pick = art.settlement({id: place.id, type: place.type, terrain: place.terrain ?? undefined, kingdom}, {season});
  return pick ?? null;
}

// The character's current place from /exploration (a settlement, or the settlement a building stands in).
const SETTLEMENT = new Set(['city', 'village', 'fortress', 'fiefdom', 'religious']);
export function currentPlace(ex) {
  const places = [...(ex?.places ?? [])], here = places.find(p => p.id === ex?.location) ?? null;
  if (!here) { // on the road or in the open country of a realm: the realm's own seat (city, then fortress, fiefdom, village)
    for (const t of ['city', 'fortress', 'fiefdom', 'village']) { const seat = places.filter(p => p.type === t).sort((a, b) => String(a.id).localeCompare(String(b.id)))[0]; if (seat) return {...seat, regional: true}; }
    return null;
  }
  if (SETTLEMENT.has(here.type)) return here;
  const parent = places.find(p => p.id === (here.parent ?? here.settlement ?? here.city));
  return parent ?? here;
}

// The context column, as data (pure; tested without a browser).
export const QUICK_LINKS = [['Map', 'Atlas'], ['Daily life', 'Current settlement'], ['Market', 'Market'], ['Pending decisions', 'Pending decisions'], ['Family', 'Family'], ['Chronicle', 'Chronicle']];
export function sideModel(s, {place = null, have = new Set(), current = null} = {}) {
  const a = s?.actor ?? {};
  const where = [place && !place.regional ? place.name : null, s?.region?.name].filter(Boolean); // the realm's seat is only the hero's picture, never 'where you are'
  return {
    id: a.id ?? null, name: a.name ?? '', age: a.age ?? null,
    where: where.length ? [...new Set(where)].join(', ') : null,
    when: ['Day ' + (s?.day ?? 0), s?.weather?.season].filter(Boolean).join(' · '),
    stats: [['Gold', a.gold], ['Provisions', a.food], ['Soldiers', a.soldiers], ['Renown', a.renown]].filter(([, v]) => v != null),
    links: QUICK_LINKS.filter(([p]) => have.has(p) && p !== current).map(([page, label]) => ({page, label})),
  };
}

// A heater shield in the house tinctures (appearance.js heraldryOf), as an SVG string. Same divisions as the atlas.
export function armsSvg(arms, size = 64) {
  const f = arms?.colours?.field ?? (/^#/.test(arms?.field ?? '') ? arms.field : '#6b5a44');
  const o = arms?.colours?.other ?? (/^#/.test(arms?.other ?? '') ? arms.other : '#d8cfb6'), d = arms?.division ?? 'plain';
  const w = 40, h = 52, P = 'M2 2h40v26q0 14-20 22Q2 42 2 28Z';
  const part = {'per-pale': '<rect x="22" y="0" width="22" height="56"/>', 'per-fess': '<rect x="0" y="26" width="44" height="30"/>',
    'per-bend': '<path d="M2 2L42 50H2Z"/>', quarterly: '<rect x="22" y="0" width="22" height="26"/><rect x="0" y="26" width="22" height="30"/>',
    chevron: '<path d="M2 42L22 18L42 42V30L22 6L2 30Z"/>', fess: '<rect x="0" y="20" width="44" height="12"/>', pale: '<rect x="17" y="0" width="10" height="56"/>',
    saltire: `<path d="M2 2L42 50M42 2L2 50" stroke="${o}" stroke-width="7"/>`, cross: '<rect x="18" y="0" width="8" height="56"/><rect x="0" y="16" width="44" height="8"/>'}[d] ?? '';
  return `<svg class="ioCineShield" viewBox="0 0 44 54" width="${size}" height="${Math.round(size * h / w)}" aria-hidden="true"><defs><clipPath id="ioCineSh"><path d="${P}"/></clipPath></defs><path d="${P}" fill="${f}"/><g clip-path="url(#ioCineSh)" fill="${o}">${part}</g><path d="${P}" fill="none" stroke="#c9aa71" stroke-width="1.6"/></svg>`;
}

const GOLD = '#c9aa71';
export const CSS = `
/* ---- page shell (lane #64): wide layout ---- */
body.ioCine{max-width:none!important}
body.ioCine #main.ioCineLayout{max-width:none}
:where(body.ioCine #main>section:not(.ioAtlasPage)){background:linear-gradient(180deg,#24201b,#1b1814)!important;border-color:#6f6046!important;border-radius:10px!important;box-shadow:0 10px 30px #0006}
/* hero strip */
body.ioShell.ioCine .pageHero[data-cine-art]{position:relative!important;display:flex!important;flex-direction:column;justify-content:flex-end;box-sizing:border-box;height:clamp(140px,22vh,240px);min-height:0!important;margin:-18px -22px 18px!important;padding:0 24px 14px!important;border:0!important;border-bottom:1px solid #8e7954!important;border-radius:10px 10px 0 0!important;overflow:hidden;background:#15120e!important}
body.ioCine .ioCineArt{position:absolute;inset:0;z-index:0}
body.ioCine .ioCineArt>figure{height:100%}
body.ioCine .ioCineArt::after{content:'';position:absolute;inset:0;background:linear-gradient(0deg,#0f0c09f2 0%,#0f0c0999 38%,#0f0c0900 75%),linear-gradient(90deg,#0f0c09b0,#0f0c0900 60%);pointer-events:none}
body.ioCine .ioCineArms{width:100%;height:100%;display:flex!important;align-items:center;justify-content:flex-end;padding-right:6%;box-sizing:border-box;background:radial-gradient(120% 140% at 85% 40%,#3b2c1a 0%,#1d1711 55%,#120e0a 100%),#15120e}
body.ioCine .ioCineArms .ioCineShield{opacity:.85;filter:drop-shadow(0 4px 12px #000c);width:clamp(56px,9vh,96px);height:auto}
body.ioShell.ioCine .pageHero[data-cine-art]>span{display:none}
body.ioCine .pageHero .ioCineKicker{position:relative;z-index:1;font:600 12px/1.2 system-ui;letter-spacing:.18em;text-transform:uppercase;color:${GOLD}}
body.ioShell.ioCine .pageHero[data-cine-art] h2{position:relative;z-index:1;margin:4px 0 0;font:600 clamp(24px,2.4vw,34px)/1.15 Georgia,'Palatino Linotype',serif;color:#f6ead0;text-shadow:0 2px 12px #000}
/* type: headings with a thin heraldic rule */
:where(body.ioCine #main>section:not(.ioAtlasPage)) :where(h2,h3){font-family:Georgia,'Palatino Linotype',serif;color:#f3e7cc;padding-bottom:6px;background:linear-gradient(90deg,${GOLD},#c9aa7166 30%,#c9aa7100 70%) left bottom/100% 1px no-repeat}
:where(body.ioCine #main>section:not(.ioAtlasPage) .pageHero) h2{background:none;padding:0}
:where(body.ioCine #main>section:not(.ioAtlasPage)) article{background:linear-gradient(#2a2622,#211e1b);border:1px solid #4f4535;border-radius:10px}
:where(body.ioCine #main>section:not(.ioAtlasPage)) p{line-height:1.5}
/* buttons and fields in the atlas button style (components' own classes still win) */
:where(body.ioCine #main>section:not(.ioAtlasPage)) button{background:#33302c;color:#eadfc8;border:1px solid #6f6046;border-radius:6px;padding:9px 16px;min-height:44px;font:inherit;box-shadow:none}
:where(body.ioCine #main>section:not(.ioAtlasPage)) button:hover:not(:disabled){border-color:${GOLD};background:#3a352f}
:where(body.ioCine #main>section:not(.ioAtlasPage)) button:disabled{opacity:.5;cursor:not-allowed}
:where(body.ioCine #main>section:not(.ioAtlasPage)) :where(select,input:not([type=checkbox]):not([type=radio]):not([type=range])){background:#1c1a17;color:#eadfc8;border:1px solid #6f6046;border-radius:6px;min-height:44px}
/* ---- context column (desktop) ---- */
body.ioCine .ioCineSide{display:none}
@media (min-width:1100px){
  body.ioShell.ioCine #main.ioCineLayout{padding-right:348px}
  body.ioCine .ioCineSide{display:flex;flex-direction:column;gap:12px;position:fixed;z-index:44;top:112px;right:20px;width:308px;max-height:calc(100vh - 132px);overflow:auto;box-sizing:border-box;color:#eadfc8;font:14px/1.4 system-ui}
  body.ioCine.ioMapFirst .ioCineSide{display:none}
}
body.ioCine .ioCineCard{border:1px solid #8e7954;border-radius:10px;background:linear-gradient(#2a2622,#211e1b);box-shadow:0 10px 30px #0006;padding:14px}
body.ioCine .ioCineWho{display:flex;gap:12px;align-items:center}
body.ioCine .ioCineFace{width:88px;height:88px;flex:none;border-radius:8px;overflow:hidden;border:1px solid #8e7954;background:#15120e;display:grid;place-items:center}
body.ioCine .ioCineName{font:600 18px/1.2 Georgia,serif;color:#f6ead0}
body.ioCine .ioCineMute{color:#bfae8c;font-size:14px}
body.ioCine .ioCineHead{margin:0 0 8px;font:600 12px/1 system-ui;letter-spacing:.16em;text-transform:uppercase;color:${GOLD};padding-bottom:6px;background:linear-gradient(90deg,${GOLD},#c9aa7100) left bottom/100% 1px no-repeat}
body.ioCine .ioCineStats{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0}
body.ioCine .ioCineStats div{border:1px solid #4f4535;border-radius:6px;padding:6px 8px;background:#1c1a17}
body.ioCine .ioCineStats dt{font-size:12px;color:#bfae8c}body.ioCine .ioCineStats dd{margin:0;font:600 16px Georgia,serif;color:#f3e7cc}
body.ioCine .ioCineLinks{display:grid;gap:6px}
body.ioCine .ioCineLinks button{margin:0;text-align:left;background:#33302c;color:#eadfc8;border:1px solid #6f6046;border-radius:6px;padding:9px 12px;min-height:44px;font:14px system-ui;cursor:pointer}
body.ioCine .ioCineLinks button:hover{border-color:${GOLD}}
/* ---- phone ---- */
@media (max-width:899px){
  body.ioShell.ioCine .pageHero[data-cine-art]{height:clamp(104px,16vh,150px);margin:-14px -14px 14px!important;padding:0 14px 10px!important;border-radius:6px 6px 0 0!important}
  body.ioShell.ioCine .pageHero[data-cine-art] h2{font-size:22px}
  body.ioCine .pageHero .ioCineKicker{font-size:14px;letter-spacing:.12em}
  /* tap targets: navigation */
  body.ioCine .ioTop button,body.ioCine .ioBell,body.ioCine .ioIconBtn,body.ioCine .ioCrumb .ioIconBtn,body.ioCine .ioCrumb .ioPick,body.ioCine .ioStatusX,body.ioCine .ioResume button,body.ioCine .ioResume .ioResumeX{min-height:44px!important;min-width:44px!important}
  body.ioCine .ioAccountMenu summary{min-height:44px;min-width:44px;box-sizing:border-box;justify-content:center}
  body.ioCine .ioMono{width:36px;height:36px;font-size:14px}
  body.ioCine .ioCrumb .ioPick small{font-size:14px}
  body.ioCine .ioSound input[type=range]{min-height:44px}
  body.ioCine .ioCrumb{height:52px!important}
  body.ioCine #main{padding-top:112px!important}
  body.ioCine .ioCrumb .ioDutyM,body.ioCine .ioCrumb .ioPick{font-size:14px}
  body.ioCine .ioStatus{font-size:14px}body.ioCine .ioStatus .io-k{font-size:14px}
  body.ioCine .ioBottom button{font-size:14px;letter-spacing:-.01em}
  body.ioCine .ioBottom .ioBadge,body.ioCine .ioBell .ioBadge{font-size:14px;line-height:1.2}
  body.ioCine .ioSheet .ioSec,body.ioCine .ioRail .ioSec{min-height:44px;font-size:15px;display:flex;align-items:center}
  body.ioCine .ioGroup{font-size:14px}
  body.ioCine .ioAccountList button,body.ioCine .ioAccountList summary{min-height:44px;font-size:15px}
  body.ioCine .ioAccountHead{font-size:14px}
  body.ioCine .ioSound{font-size:14px}
  body.ioCine .ioFind input{min-height:44px;font-size:16px}
  /* tap targets: atlas controls (the map itself is not touched) */
  body.ioCine .ioCtl{width:44px!important;height:44px!important;min-width:44px!important;min-height:44px!important}
  body.ioCine .ioHudMe,body.ioCine .ioHudMe .ioSelfFace{min-width:44px!important;min-height:44px!important;width:44px!important;height:44px!important}
  body.ioCine .ioHudBtns button{min-height:44px!important;font-size:14px!important}
  body.ioCine .ioAtlasHud,body.ioCine .ioHudRegion,body.ioCine .ioHudRoad,body.ioCine .ioHudSky{font-size:14px!important}
  body.ioCine .ioAtlasSearch{min-height:44px!important;height:44px!important;font-size:16px!important}
  body.ioCine .ioLayersPanel,body.ioCine .ioKey,body.ioCine .ioCounts,body.ioCine .ioBrowseMore,body.ioCine .ioAtlasBrowse{font-size:14px!important}
  body.ioCine .ioBrowseRegion{font-size:14px!important}
  body.ioCine .ioLayerRow{min-height:44px!important;font-size:14px!important;display:flex;align-items:center}
  body.ioCine .ioLayersPanel button,body.ioCine .ioAtlasBrowse button{min-height:44px!important;font-size:14px!important}
  body.ioCine .maplibregl-ctrl-group button{width:44px!important;height:44px!important}
  /* tap targets: sheets (Notifications, Sign-in & security, other kit sheets; not the inspect card) */
  body.ioCine .ioKitSheet:not(:has(.ioInspect)) .ioBtn{min-height:44px!important;font-size:15px!important} /* the atlas place card (inspect-ui.js) is Gravity's */
  body.ioCine .ioKitSheet .ioSheetX,body.ioCine .ioKitSheet .ioSheetHead button{min-width:44px!important;min-height:44px!important}
  body.ioCine .ioKitSheet .ioSheetBody{font-size:15px}
  body.ioCine .ioKitSheet :where(input:not([type=checkbox]):not([type=radio]),select){min-height:44px;font-size:16px;box-sizing:border-box}
  body.ioCine .ioKitSheet .ioAuthField span,body.ioCine .ioKitSheet .ioNote,body.ioCine .ioKitSheet .ioKitChoiceText,body.ioCine .ioKitSheet th,body.ioCine .ioKitSheet td{font-size:14px!important}
  body.ioCine .ioKitSheet .ioKitChoice{min-height:44px}
  body.ioCine .ioKitSheet small{font-size:14px!important}
  body.ioCine .ioKitSheet .ioAuthCheck{min-height:44px}
  body.ioCine .ioKitSheet input[type=checkbox]{appearance:none;-webkit-appearance:none;box-sizing:border-box;width:44px;height:44px;min-width:44px;margin:0;padding:10px;flex:none;cursor:pointer;border:0;border-radius:6px;background:#1c1a17 content-box;box-shadow:inset 0 0 0 10px #241f1b,inset 0 0 0 12px #a88a53}
  body.ioCine .ioKitSheet input[type=checkbox]:checked{background:#c9aa71 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M5 12l5 5 9-10' fill='none' stroke='%231a140c' stroke-width='3'/%3E%3C/svg%3E") center/18px no-repeat content-box}
  body.ioCine .ioKitSheet input[type=checkbox]:focus-visible{outline:2px solid #fff3cf;outline-offset:-6px}
  body.ioCine .ioKitSheet table{border-collapse:collapse}
  body.ioCine .ioKitSheet td,body.ioCine .ioKitSheet th{padding:0 2px}
}
@media (prefers-reduced-motion:reduce){body.ioCine .ioCineArt img{transition:none}}
`;

// ---------------------------------------------------------------------------------------------------
// Browser side. Everything below runs only after mountCinematicShell() is called (flag on).
const st = {mounted: false, art: null, AF: null, place: null, placeKey: null, arms: null, armsFor: null, ctx: null, observer: null};
const h = (doc, tag, cls, parent) => { const e = doc.createElement(tag); if (cls) e.className = cls; parent?.append(e); return e; };
const sessionToken = () => { try { return sessionStorage.getItem('token') ?? localStorage.getItem('token'); } catch { return null; } };

function heraldicFallback(doc) {
  return () => { const d = doc.createElement('div'); d.className = 'ioCineArms'; d.innerHTML = armsSvg(st.arms, 72); return d; };
}

// Decorate one page: put an ArtFrame behind the existing hero heading. The section's own content is untouched.
export function decorate(sec, {doc = globalThis.document, route = null} = {}) {
  const page = sec?.dataset?.page;
  if (!page || HERO_SKIP.has(page) || sec.classList?.contains('ioAtlasPage')) return false;
  let hero = sec.querySelector(':scope > .pageHero');
  if (!hero) { hero = doc.createElement('div'); hero.className = 'pageHero'; hero.dataset.cineAdded = '1'; const t = h(doc, 'h2', null, hero); t.textContent = route?.label ?? page; }
  if (sec.firstElementChild !== hero) sec.prepend(hero); // the strip always heads the page (a component may have been put above it)
  hero.querySelector(':scope > .ioCineArt')?.remove(); hero.querySelector(':scope > .ioCineKicker')?.remove();
  const holder = doc.createElement('div'); holder.className = 'ioCineArt'; holder.setAttribute('aria-hidden', 'true');
  const pick = heroArtFor(st.art, page, {place: st.place, region: st.ctx?.s?.region ? {...st.ctx.s.region, season: st.ctx.s.weather?.season ?? st.ctx.s.region.season} : null});
  const frame = st.AF?.artFrame(pick, {kind: 'banner', height: '100%', alt: '', frameStyle: 'height:100%;', className: 'ioCineFrame', fallback: heraldicFallback(doc), doc, sizes: '(max-width: 899px) 100vw, 900px'});
  if (frame) holder.append(frame);
  hero.dataset.cineArt = pick ? pick.id : 'heraldic';
  hero.prepend(holder);
  if (route && route.group && route.group !== 'Other') { const k = doc.createElement('div'); k.className = 'ioCineKicker'; k.textContent = route.group; holder.after(k); }
  return true;
}

function renderSide(doc) {
  const s = st.ctx?.s; if (!s) return;
  const nav = globalThis.window?.IronNav;
  const have = new Set([...(doc.getElementById('main')?.children ?? [])].map(x => x.dataset?.page).filter(Boolean));
  const m = sideModel(s, {place: st.place, have, current: nav?.current});
  let side = doc.getElementById('ioCineSide');
  if (!side) { side = h(doc, 'aside', 'ioCineSide', doc.body); side.id = 'ioCineSide'; side.setAttribute('aria-label', 'Your character at a glance'); }
  side.replaceChildren();
  const who = h(doc, 'div', 'ioCineCard', side), row = h(doc, 'div', 'ioCineWho', who), face = h(doc, 'div', 'ioCineFace', row), txt = h(doc, 'div', null, row);
  h(doc, 'div', 'ioCineName', txt).textContent = m.name;
  if (m.age != null) h(doc, 'div', 'ioCineMute', txt).textContent = 'Age ' + m.age;
  if (m.where) h(doc, 'div', 'ioCineMute', txt).textContent = m.where;
  h(doc, 'div', 'ioCineMute', txt).textContent = m.when;
  if (m.id && st.AF) st.AF.mountPortrait(face, m.id, {kind: 'avatar', size: 88, alt: m.name, fallback: () => { const d = doc.createElement('div'); d.className = 'ioCineArms'; d.style.cssText = 'justify-content:center;padding:0'; d.innerHTML = armsSvg(st.arms, 54); return d; }, token: sessionToken(), doc, round: 0});
  if (m.stats.length) {
    const c = h(doc, 'div', 'ioCineCard', side); h(doc, 'p', 'ioCineHead', c).textContent = 'Household';
    const dl = h(doc, 'dl', 'ioCineStats', c);
    for (const [k, v] of m.stats) { const d = h(doc, 'div', null, dl); h(doc, 'dt', null, d).textContent = k; h(doc, 'dd', null, d).textContent = String(v); }
  }
  if (m.links.length) {
    const c = h(doc, 'div', 'ioCineCard', side); c.setAttribute('role', 'navigation'); c.setAttribute('aria-label', 'Quick links'); h(doc, 'p', 'ioCineHead', c).textContent = 'Go to'; // a div, not <nav>: mobile.html styles every nav
    const list = h(doc, 'div', 'ioCineLinks', c);
    for (const l of m.links) { const b = h(doc, 'button', null, list); b.type = 'button'; b.textContent = l.label; b.onclick = () => nav?.go?.(l.page); }
  }
}

function decorateAll(doc) {
  const routeFor = globalThis.window?.IronNav?.routeForPage;
  for (const sec of [...(doc.getElementById('main')?.children ?? [])]) if (sec.dataset?.page) decorate(sec, {doc, route: routeFor?.(sec.dataset.page) ?? null});
}

// Load what the hero needs (approved catalogue, ArtFrame, the player's place and arms). Read-only requests.
async function refreshContext(ctx) {
  const s = ctx.s, key = (s?.actor?.id ?? '') + '|' + (s?.day ?? '') + '|' + (s?.actor?.regionId ?? '');
  const jobs = [];
  if (!st.art) jobs.push(import('/cinematic-ui.js?v=4').then(ui => ui.loadCinematic()).then(a => { st.art = a; }).catch(() => {}));
  if (!st.AF) jobs.push(import('/art-frame.js?v=1').then(m => { st.AF = m; }).catch(() => {}));
  if (st.placeKey !== key && ctx.api) { st.placeKey = key; jobs.push(ctx.api('/exploration').then(ex => { st.place = currentPlace(ex); }).catch(() => { st.place = null; })); }
  if (st.armsFor !== s?.actor?.id && ctx.api) { st.armsFor = s?.actor?.id; jobs.push(ctx.api('/appearance').then(v => { st.arms = v?.heraldry ?? v?.appearance?.heraldry ?? null; }).catch(() => { st.arms = null; })); }
  await Promise.all(jobs);
}

// Called by nav-shell.js after each full render, only when the flag is on.
export async function mountCinematicShell(ctx, {doc = globalThis.document} = {}) {
  if (!doc?.body) return false;
  st.ctx = ctx;
  if (!st.mounted) {
    st.mounted = true;
    const style = h(doc, 'style', null, doc.head); style.id = 'ioCineCss'; style.textContent = CSS;
    doc.body.classList.add('ioCine');
    const main = doc.getElementById('main');
    if (main && globalThis.MutationObserver) {
      st.observer = new MutationObserver(() => { main.classList.add('ioCineLayout'); if (main.children.length && ![...main.children].some(c => c.querySelector?.(':scope > .pageHero > .ioCineArt'))) decorateAll(doc); });
      st.observer.observe(main, {childList: true});
    }
  }
  doc.getElementById('main')?.classList.add('ioCineLayout');
  decorateAll(doc); renderSide(doc); // at once (heraldic fallback), then again with art and place
  await refreshContext(ctx);
  decorateAll(doc); renderSide(doc);
  return true;
}
