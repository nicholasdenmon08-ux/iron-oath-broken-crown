// Character-centric RPG wardrobe overlay (v0.40 Phase II; Gravity design pass re 7935438426).
// Large central approved knight flanked by body-region equipment slots, plus a compact illustrated
// inventory drawer with category filters (collapsible on 390px mobile). Zero developer labels in
// player-facing UI. Test-only sword/shield overlay sheets remain OFF by default.
import {h, chip, stateBox, ensureStyles} from './ui-kit.js';
import {houseName, houseTitle} from './house-name.js';
import {
  drawArms,
  drawFigure,
  isKnightLook,
  loadKnight2DFromBase,
  loadBaseCharacterFromBase,
  K2D,
  B2D,
  bodyKit,
  figureReady,
} from './paperdoll.js';

const css = `
.ioWardrobe{position:relative;color:#f0e4ca;background:radial-gradient(ellipse at 50% 24%,#2d241b 0%,#181410 58%,#100d0a 100%);border:1px solid #96773f;border-radius:12px;padding:14px;box-shadow:inset 0 1px 0 rgba(242,209,134,.28),0 18px 42px rgba(0,0,0,.62);display:flex;flex-direction:column;gap:12px}
.ioWTopBar{display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid rgba(150,119,63,.38);padding-bottom:8px}
.ioWTitle{display:flex;align-items:baseline;gap:10px;min-width:0}
.ioWTitle h2{margin:0;font:700 1.08rem/1.15 Georgia,serif;letter-spacing:.03em;color:#f6df9d;white-space:nowrap}
.ioWStats{display:flex;gap:10px;font-size:.8rem;color:#cfbe9c;flex-wrap:wrap}
.ioWStats b{color:#f3d689;font-weight:600}
.ioWBadge{font:600 .72rem/1.2 Georgia,serif;letter-spacing:.08em;text-transform:uppercase;padding:3px 10px;border-radius:999px;border:1px solid #a88645;background:rgba(39,30,18,.92);color:#f3d997;white-space:nowrap}
.ioWBadge.preview{border-color:#ebb954;background:rgba(98,64,16,.96);color:#fff6d6}

/* Character-centric paper-doll arena */
.ioWArena{display:grid;grid-template-columns:minmax(186px,218px) 1fr minmax(186px,218px);gap:12px;align-items:center}
.ioWCol{display:flex;flex-direction:column;gap:8px}
.ioWCenter{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:390px;border-radius:10px;background:radial-gradient(ellipse at 50% 42%,rgba(196,154,74,.14) 0%,rgba(54,43,31,.42) 48%,rgba(16,13,10,.78) 100%);border:1px solid rgba(160,128,68,.55);padding:10px;box-shadow:inset 0 0 36px rgba(0,0,0,.62),inset 0 1px 0 rgba(255,229,165,.2)}
.ioWHeroWrap{position:relative;width:100%;display:flex;align-items:center;justify-content:center;flex:1;min-height:310px}
.ioWHeroImg{max-width:100%;max-height:355px;width:auto;height:auto;object-fit:contain;border-radius:8px;filter:drop-shadow(0 12px 22px rgba(0,0,0,.72));mask-image:radial-gradient(ellipse 72% 90% at 50% 50%,#000 72%,transparent 100%);-webkit-mask-image:radial-gradient(ellipse 72% 90% at 50% 50%,#000 72%,transparent 100%)}
.ioWHeroWrap canvas{max-width:100%;max-height:355px;width:auto;height:auto;filter:drop-shadow(0 10px 18px rgba(0,0,0,.65))}
.ioWCenterBar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center}
.ioWViews{display:flex;gap:4px}
.ioWViews button{font:600 .7rem/1 Georgia,serif;padding:5px 9px;min-height:auto;background:#221c16;color:#d6c49e;border:1px solid #6b5739;border-radius:5px;cursor:pointer}
.ioWViews button.on{border-color:#e2b658;color:#fff7e2;background:linear-gradient(180deg,#403220,#282015)}
.ioWSubNote{font-size:.7rem;color:#b8a27c;letter-spacing:.03em}

/* Engraved body-region equipment slots */
.ioWSlot{display:flex;align-items:center;gap:8px;border:1px dashed #635135;border-radius:8px;padding:7px 9px;min-height:50px;background:linear-gradient(180deg,rgba(36,30,24,.9),rgba(22,18,14,.92));cursor:pointer;text-align:left;transition:border-color .15s,background .15s;color:#f0e4ca}
.ioWSlot:hover{border-color:#a88645}
.ioWSlot.filled{border-style:solid;border-color:#9d7e45;box-shadow:inset 0 1px 0 rgba(239,207,132,.18)}
.ioWSlot.drop{border-color:#f0c461;background:#352a1b}
.ioWSlotIcon{width:28px;height:28px;flex:0 0 28px;border-radius:6px;display:grid;place-items:center;background:linear-gradient(145deg,#2d251c,#191510);border:1px solid #7c643a;color:#e6c574;font:700 .76rem/1 Georgia,serif}
.ioWSlotIcon svg{width:17px;height:17px;display:block}
.ioWItemHead .ic svg{width:14px;height:14px;display:block}
.ioWSlotBody{min-width:0;flex:1}
.ioWSlotBody small{display:block;color:#b79a66;text-transform:uppercase;letter-spacing:.07em;font-size:.69rem;font-weight:600}
.ioWSlotBody .name{display:block;font:600 .78rem/1.2 Georgia,serif;color:#f3e7cf;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ioWSlotBody .empty{color:#7f7058;font-style:italic;font-weight:400}
.ioWSlotX{background:none;border:1px solid #5f4e34;color:#d6b773;border-radius:4px;font-size:.7rem;padding:2px 6px;min-height:auto;cursor:pointer;flex:0 0 auto}
.ioWSlotX:hover{border-color:#e5b957;color:#fff4d0}

/* Compact illustrated inventory drawer */
.ioWDrawer{border:1px solid #78603a;border-radius:9px;background:rgba(20,17,13,.92);overflow:hidden}
.ioWDrawerHead{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 10px;background:linear-gradient(180deg,#2a2219,#1e1913);border-bottom:1px solid rgba(120,96,58,.45);flex-wrap:wrap}
.ioWFilters{display:flex;gap:5px;flex-wrap:wrap}
.ioWFilters button{font:600 .73rem/1 Georgia,serif;padding:5px 10px;min-height:auto;background:#1e1914;color:#cbb895;border:1px solid #594932;border-radius:999px;cursor:pointer}
.ioWFilters button.on{border-color:#e0b557;color:#fff6e2;background:linear-gradient(180deg,#443521,#2c2215)}
.ioWDrawerToggle{display:none;font:600 .75rem/1 Georgia,serif;padding:6px 10px;min-height:auto;background:#2f261b;color:#f3d893;border:1px solid #96773f;border-radius:6px;cursor:pointer}
.ioWDrawerBody{padding:9px 10px;display:flex;flex-direction:column;gap:8px}
.ioWDrawer.collapsed .ioWDrawerBody{display:none}
.ioWRail{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;scroll-snap-type:x proximity}
.ioWRail::-webkit-scrollbar{height:6px}.ioWRail::-webkit-scrollbar-thumb{background:#6b5738;border-radius:3px}
.ioWItem{flex:0 0 156px;scroll-snap-align:start;display:flex;flex-direction:column;gap:4px;text-align:left;background:linear-gradient(180deg,#26201a,#1b1712);border:1px solid #594a34;border-radius:8px;padding:8px;color:#ede1c8;cursor:pointer;font:inherit;min-height:auto;transition:border-color .15s,box-shadow .15s}
.ioWItem:hover{border-color:#a88645}
.ioWItem.sel{border-color:#e5b957;box-shadow:inset 0 0 0 1px #e5b957,0 2px 10px rgba(0,0,0,.4)}
.ioWItem.worn{border-color:#8e7342;background:linear-gradient(180deg,#30281d,#221c15)}
.ioWItemHead{display:flex;align-items:center;gap:6px}
.ioWItemHead .ic{width:22px;height:22px;flex:0 0 22px;border-radius:5px;display:grid;place-items:center;background:#191510;border:1px solid #6e5938;color:#e0bc68;font:700 .68rem/1 Georgia,serif}
.ioWItem strong{font:600 .83rem/1.15 Georgia,serif;color:#f5ebd6;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ioWItem small{color:#b19d7a;font-size:.72rem}
.ioWItem .ioChips{margin:0;gap:3px}.ioWItem .ioChip{padding:1px 5px;font-size:.72rem}

.ioWDetail{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 10px;border:1px solid #8c703c;border-radius:8px;background:linear-gradient(180deg,#272018,#1b1611)}
.ioWDetailInfo{min-width:200px;flex:1}
.ioWDetailInfo strong{font:700 .9rem/1.2 Georgia,serif;color:#f7e2a5}
.ioWDetailInfo p{margin:2px 0 0;font-size:.78rem;color:#d2c09d}
.ioWCmp b.up{color:#9fd89b}.ioWCmp b.down{color:#f0a38f}
.ioWDetailActs{display:flex;gap:7px;align-items:center;flex-wrap:wrap}
.ioWDetailActs .why{color:#f2b6a6;font-size:.78rem}
.ioWStatus{margin:0;font-size:.75rem;color:#bfa982;min-height:1em}
.ioWardrobe button:focus-visible{outline:2px solid #f0c969;outline-offset:2px}

@media (max-width:899px){
  .ioWardrobe{padding:10px;gap:9px;border-radius:10px}
  .ioWTopBar{flex-wrap:wrap;gap:6px}
  .ioWArena{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:7px}
  .ioWCenter{grid-column:1 / -1;order:-1;min-height:310px;padding:8px}
  .ioWHeroWrap{min-height:255px}
  .ioWHeroImg,.ioWHeroWrap canvas{max-height:290px}
  .ioWCol{gap:6px;min-width:0}
  .ioWSlot{padding:5px 4px 5px 7px;min-height:48px;gap:5px;min-width:0;max-width:100%;overflow:hidden}
  .ioWSlot.filled .ioWSlotIcon{display:none}
  .ioWSlotX{min-width:44px;min-height:44px;padding:0;display:inline-flex;align-items:center;justify-content:center;font-size:.95rem}
  .ioWViews button,.ioWFilters button,.ioWDrawerToggle,.ioWDetailActs button{min-height:44px;padding:8px 12px}
  .ioWSlotIcon{width:24px;height:24px;flex-basis:24px;font-size:.7rem}
  .ioWStats,.ioWDetailInfo p,.ioWDetailActs .why,.ioWStatus{font-size:.875rem}
  .ioWSlotBody .name{font-size:.8rem}
  .ioWDrawerToggle{display:inline-flex;align-items:center}
  .ioWRail{display:grid;grid-template-columns:1fr 1fr;overflow-x:visible;gap:6px}
  .ioWItem{flex:auto}
}
@media (prefers-reduced-motion:reduce){.ioWSlot,.ioWItem{transition:none}}`;

const LEFT_SLOTS = ['head', 'shoulders', 'cloak', 'arms', 'hands', 'main'];
const RIGHT_SLOTS = ['torso', 'accessory', 'off', 'legs', 'feet', 'mount'];
const SLOT_GLYPH = {
  head: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 13c0-5 3-9 7-9s7 4 7 9v4l-3 2H8l-3-2v-4Z"/><path d="M9 12h6M12 12v7"/></svg>',
  torso: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 5 9 4h6l2 1 3 3-2 4-2-1v8l-4 1-4-1v-8l-2 1-2-4 3-3Z"/><path d="M12 4v16"/></svg>',
  shoulders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 12c0-4 3-6 6-6h6c3 0 6 2 6 6v3l-4-1-1-3H8l-1 3-4 1v-3Z"/></svg>',
  arms: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m8 4 8 0-1 16H9L8 4Z"/><path d="M9 9h6M9 14h6"/></svg>',
  hands: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 11V6h2v4h1V4h2v6h1V5h2v6h1V7h2v8a5 5 0 0 1-5 5H11a4 4 0 0 1-4-4v-5Z"/></svg>',
  legs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 4h10l-1 16h-3l-1-8-1 8H8L7 4Z"/></svg>',
  feet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M8 4h6v9l5 3v3H7V4Z"/></svg>',
  cloak: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M9 4h6l4 15-7-2-7 2L9 4Z"/><circle cx="12" cy="6" r="1.4"/></svg>',
  main: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M19 4 9 14M6 12l6 6M7 17l-3 3"/><path d="m14 4 5 0 0 5"/></svg>',
  off: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z"/><path d="M12 3v18"/></svg>',
  accessory: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="14" r="5"/><path d="m9 6 3-2 3 2-3 3-3-3Z"/></svg>',
  mount: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M6 19v-6l4-6 3-3 3 2 1 3-3 2v8M10 13h6l2 6"/></svg>',
};
const slotIcon = slot => { const sp = document.createElement('span'); sp.innerHTML = SLOT_GLYPH[slot] ?? ''; sp.setAttribute('aria-hidden', 'true'); return sp; };
export const KINGDOM_SWATCH = Object.freeze({
  Yamamah:    Object.freeze({primary: '#c9a26b', accent: '#7f3b2a', note: 'Wrapped linen & sun-dyed wool'}),
  Ashford:    Object.freeze({primary: '#5d6f3a', accent: '#8b5a2b', note: 'Hearthland wool & russet leather'}),
  Northreach: Object.freeze({primary: '#4a5560', accent: '#2b4f8c', note: 'Slate wool & fur-trimmed cloak'}),
  Valewood:   Object.freeze({primary: '#3d5a35', accent: '#6b4a2e', note: 'Forest green & hooded wool'}),
  Dunmere:    Object.freeze({primary: '#556b5a', accent: '#3c4a54', note: 'Fen-green & greyed stormcloth'}),
  Westmark:   Object.freeze({primary: '#2b4f8c', accent: '#e8e4d8', note: 'Maritime blue & salt-linen'}),
});

// Pure compatibility helper matching apparel.js rules for UI preview, comparison & market checks.
export function describeCompatibility(item, data) {
  if (!item || !data) return {projectedWeight: 0, overWeight: false, conflict: null, marketWhy: null, ownedCount: 0, replaces: []};
  const owned = Array.isArray(data.owned) ? data.owned : [];
  const limit = Number(data.limit ?? 30);
  const curWeight = Number(data.weight ?? 0);
  const wornInSlot = owned.find(o => o.worn && o.slot === item.slot && o.id !== item.id);
  const wornOff = item.hands === 2 ? owned.find(o => o.worn && o.slot === 'off') : null;
  const wornMain = item.slot === 'off' ? owned.find(o => o.worn && o.slot === 'main') : null;
  const ownedCount = owned.filter(o => o.type === item.type).length;

  const replaces = [];
  let delta = Number(item.weight ?? 0);
  if (!item.worn) {
    if (wornInSlot) { delta -= Number(wornInSlot.weight ?? 0); replaces.push(wornInSlot.name); }
    if (wornOff) { delta -= Number(wornOff.weight ?? 0); replaces.push(wornOff.name); }
  } else {
    delta = 0;
  }
  const projectedWeight = Math.max(0, Math.round((curWeight + delta) * 10) / 10);
  const overWeight = !item.worn && projectedWeight > limit;

  let conflict = null;
  if (!item.worn && wornOff) conflict = `Two-handed: leaves ${wornOff.name} aside`;
  else if (!item.worn && item.slot === 'off' && wornMain?.hands === 2) conflict = `${wornMain.name} needs both hands: put it away first`;

  let marketWhy = null;
  if (item.market) {
    if (!data.market) marketWhy = 'Visit a market to buy';
    else if (ownedCount >= 3) marketWhy = 'Already own 3 of these';
    else if (Number(data.gold ?? 0) < Number(item.price ?? 0)) marketWhy = `Need ${item.price} gold`;
  }
  return {projectedWeight, overWeight, conflict, marketWhy, ownedCount, replaces};
}

const FILTERS = [
  ['all', 'All', () => true],
  ['armour', 'Armour', it => ['head', 'torso', 'shoulders', 'arms', 'hands', 'legs', 'feet'].includes(it.slot)],
  ['weapons', 'Arms', it => ['main', 'off'].includes(it.slot)],
  ['attire', 'Attire', it => ['cloak', 'accessory'].includes(it.slot)],
  ['mounts', 'Mounts', it => it.slot === 'mount'],
  ['market', 'Market', () => true],
];
const VIEW_OPTS = [['front', 'Front'], ['3q', '3/4'], ['side', 'Side']];

export async function mountWardrobe(host, {
  api,
  onChanged,
  knightKit = null,
  knightBaseUrl = null,
  baseKit = null,
  baseCharUrl = null,
  heroKnightUrl = null,
  portraitUrl = null,
  allowTestOnlyProps = false,
  itemIcons = null,
  allowDevRefIcons = false,
} = {}) {
  ensureStyles();
  if (!document.getElementById('ioWardrobeCss')) document.head.append(h('style', {id: 'ioWardrobeCss', text: css}));
  const call = api ?? window.api;
  host.replaceChildren(stateBox('loading', 'Opening your armory…'));
  const iconFor = (type, slot) => {
    const entry = itemIcons?.[type];
    const allowed = entry && entry.src && (entry.releaseApproved === true || (allowDevRefIcons && entry.releaseStatus === 'hold-dev-ref'));
    if (allowed) {
      return h('img', {src: entry.src, alt: '', style: {width: '100%', height: '100%', objectFit: 'contain', borderRadius: '4px'}});
    }
    return slotIcon(slot);
  };

  let activeKit = knightKit ?? (K2D.ok ? K2D.kit : null);
  let activeBaseKit = baseKit;
  let portraitImg = null;
  let data, view = '3q', filter = 'all', selected = null, preview = null;
  let drawerCollapsed = typeof matchMedia === 'function' && matchMedia('(max-width: 899px)').matches;
  let lastDrawn = {kind: 'crest-fallback'};

  if (!activeKit && knightBaseUrl) {
    const res = await loadKnight2DFromBase(knightBaseUrl, {verifyHashes: true});
    if (res.ok) activeKit = res.kit;
  }
  if (!activeBaseKit && baseCharUrl) {
    const bres = await loadBaseCharacterFromBase(baseCharUrl, {verifyHashes: true});
    if (bres.ok) activeBaseKit = bres.kit;
  }
  if (portraitUrl && typeof Image === 'function') {
    portraitImg = await new Promise(resolve => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = portraitUrl;
    });
  }

  const canvas = h('canvas', {width: 340, height: 390, role: 'img', 'aria-label': 'Character appearance'});
  const ctx = canvas.getContext('2d');

  function paintStage() {
    const ap = preview ?? data?.appearance;
    if (!ap) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const own = !activeBaseKit && !!bodyKit(ap), useKnight = !!activeKit && isKnightLook(ap) && !own;
    const useBase = own || !useKnight && !!activeBaseKit;
    lastDrawn = drawFigure(ctx, ap, {
      anim: 'idle', t: 0,
      x: canvas.width / 2,
      y: (useKnight || useBase) ? 372 : 318,
      scale: (useKnight || useBase) ? 3.25 : 2.35,
      view,
      knightKit: activeKit,
      baseKit: activeBaseKit,
      portrait: portraitImg,
      allowTestOnlyProps,
    });
  }

  const lookWith = item => {
    if (!item || !data) return null;
    const ap = structuredClone(data.appearance), t = data.catalogue.find(c => c.type === item.type);
    if (!t) return null;
    ap.worn[t.slot] = {type: item.type, name: t.name, part: t.look.part, mat: t.look.mat, heraldic: t.heraldic, hands: t.hands};
    if (t.hands === 2) delete ap.worn.off;
    if (t.slot === 'off' && ap.worn.main?.hands === 2) delete ap.worn.main;
    return ap;
  };

  async function load() {
    try { data = await call('/wardrobe'); } catch (e) { host.replaceChildren(stateBox('error', e.message, load)); return; }
    preview = null; selected = null; draft = null; await figureReady(data.appearance); render();
  }

  let busy = false; // one order at a time: a double click must never buy twice
  async function act(body, label) {
    if (busy) return; busy = true;
    const status = host.querySelector('.ioWStatus'); for (const b of host.querySelectorAll('.ioWDetailActs button')) b.disabled = true;
    try {
      if (status) status.textContent = label + '…';
      await call('/wardrobe', body);
      await load();
      window.dispatchEvent(new CustomEvent('io:appearance-changed'));
      window.dispatchEvent(new CustomEvent('io:purse', {detail: {gold: data?.gold}})); // the header shows the same purse
      onChanged?.();
      const after = host.querySelector('.ioWStatus');
      if (after) after.textContent = label + ' — done.';
    } catch (e) {
      if (status) status.textContent = e.message; for (const b of host.querySelectorAll('.ioWDetailActs button')) b.disabled = false;
    } finally { busy = false; }
  }

  function cmp(item) {
    const cur = data.owned.find(o => o.worn && o.slot === item.slot);
    if (!cur || cur.id === item.id) return null;
    const d = (a, b, inv) => {
      const x = Math.round((a - b) * 10) / 10;
      return x === 0 ? h('b', {text: '±0'}) : h('b', {class: (x > 0) !== !!inv ? 'up' : 'down', text: (x > 0 ? '+' : '') + x});
    };
    return h('p', {class: 'ioWCmp'}, 'vs ', cur.name, ': protection ', d(item.protection, cur.protection), ', weight ', d(item.weight, cur.weight, true));
  }

  function onKeyDown(e) {
    if (e.key === 'Escape' && (selected || preview)) {
      selected = null; preview = null; render();
    }
  }
  host.addEventListener('keydown', onKeyDown);
  const redraw = () => { if (!host.isConnected && host.childElementCount) return document.removeEventListener('io:figure-ready', redraw); if (data && lastDrawn.kind === 'approved-base-character') paintStage(); };
  document.addEventListener('io:figure-ready', redraw);

  // The house's shield: the server's list of what may be chosen, a live picture, one button.
  let armsOpen = false, draft = null;
  function armsPanel() {
    const v = data.arms; if (!v) return null;
    const pick = draft ?? (draft = {...v.current}), names = {or: 'Gold', argent: 'Silver', gules: 'Red', azure: 'Blue', vert: 'Green', sable: 'Black', purpure: 'Purple',
      plain: 'Plain', 'per-pale': 'Split down the middle', 'per-fess': 'Split across', 'per-bend': 'Split corner to corner', quarterly: 'Quarters', chevron: 'Chevron', fess: 'Band across', pale: 'Band down', saltire: 'Diagonal cross',
      none: 'No emblem', lion: 'Lion', eagle: 'Eagle', boar: 'Boar', stag: 'Stag', star: 'Star', crescent: 'Crescent', tower: 'Tower', key: 'Key', rose: 'Rose'}, name = k => names[k] ?? k;
    const cv = h('canvas', {width: 120, height: 150, role: 'img'}), note = h('p', {class: 'ioNote', role: 'status'}), save = h('button', {type: 'button', class: 'ioBtn primary', text: 'Take these arms'});
    const all = Object.keys(v.tinctures), partner = f => all.filter(k => v.metals.includes(k) !== v.metals.includes(f));
    const list = (label, key, options) => { const s = h('select', {'aria-label': label, style: {minHeight: '44px'}}); const fill = () => { const o = options(); if (!o.includes(pick[key])) s.append(h('option', {value: pick[key], text: name(pick[key])})); for (const k of o) s.append(h('option', {value: k, text: name(k)})); s.value = pick[key]; };
      fill(); s.onchange = () => { pick[key] = s.value; if (key === 'field' && !partner(pick.field).includes(pick.other)) pick.other = partner(pick.field)[0]; show(); if (key === 'field') { others.sel.replaceChildren(); others.fill(); } }; s.disabled = !!v.why; return {sel: s, fill, node: h('label', {style: {display: 'grid', gap: '2px'}}, label, s)}; };
    const show = () => { const x = cv.getContext('2d'); x.clearRect(0, 0, 120, 150); drawArms(x, {...pick, colours: {field: v.tinctures[pick.field], other: v.tinctures[pick.other]}}, 10, 8, 100, 130);
      cv.setAttribute('aria-label', `Shield: ${name(pick.field)} and ${name(pick.other)}, ${name(pick.division)}, ${name(pick.charge)}`);
      const same = ['field', 'other', 'division', 'charge'].every(k => pick[k] === v.current[k]); save.disabled = !!v.why || same;
      note.textContent = v.why ?? (same ? 'These are your arms now.' : `Your children bear them too. You can change them again after ${v.rest} days.`); };
    const field = list('Shield colour', 'field', () => all), others = list('Second colour', 'other', () => partner(pick.field)), division = list('Pattern', 'division', () => v.divisions), charge = list('Emblem', 'charge', () => v.charges);
    save.onclick = () => { const {field, other, division, charge} = pick; act({action: 'arms', field, other, division, charge}, 'Recording your arms'); };
    const box = h('details', {class: 'ioWArms'}, h('summary', {style: {minHeight: '44px', cursor: 'pointer', display: 'flex', alignItems: 'center'}, text: 'House arms' + (v.current.house ? ' of ' + houseTitle(v.current.house) : '')}),
      h('div', {style: {display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center'}}, cv, h('div', {class: 'ioWDetailActs', style: {display: 'grid', gap: '8px', justifyItems: 'start'}}, field.node, others.node, division.node, charge.node, save, note)));
    box.open = armsOpen; box.ontoggle = () => { armsOpen = box.open; }; show(); return box;
  }

  function slotCard(slotName) {
    const s = data.slots.find(x => x.slot === slotName);
    if (!s) return null;
    const item = data.owned.find(o => o.id === s.item);
    const card = h('div', {class: 'ioWSlot' + (item ? ' filled' : ''), 'data-slot': s.slot, role: 'button', tabindex: '0', 'aria-label': s.label + (item ? ': ' + item.name : ': empty')},
      h('span', {class: 'ioWSlotIcon', 'aria-hidden': 'true'}, item ? iconFor(item.type, s.slot) : slotIcon(s.slot)),
      h('span', {class: 'ioWSlotBody'},
        h('small', {text: s.label}),
        h('span', {class: 'name' + (item ? '' : ' empty'), text: item ? item.name : 'empty'})),
      item ? h('button', {type: 'button', class: 'ioWSlotX', 'aria-label': 'Remove ' + item.name, onclick: e => { e.stopPropagation(); act({action: 'remove', slot: s.slot}, 'Removing ' + item.name); }, text: '×'}) : null);
    card.addEventListener('click', () => {
      if (item) { selected = item; preview = null; } else { filter = 'armour'; if (['main', 'off'].includes(s.slot)) filter = 'weapons'; if (['cloak', 'accessory'].includes(s.slot)) filter = 'attire'; if (s.slot === 'mount') filter = 'mounts'; drawerCollapsed = false; }
      render();
    });
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); card.click(); } });
    card.addEventListener('dragover', e => { e.preventDefault(); card.classList.add('drop'); });
    card.addEventListener('dragleave', () => card.classList.remove('drop'));
    card.addEventListener('drop', e => { e.preventDefault(); card.classList.remove('drop'); const id = e.dataTransfer.getData('text/item'); if (id) act({action: 'wear', item: id}, 'Equipping'); });
    return card;
  }

  function render() {
    const ap = preview ?? data.appearance;
    const isKnight = isKnightLook(ap);
    const useHeroImg = isKnight && !!heroKnightUrl && view === '3q' && !allowTestOnlyProps;

    let heroNode;
    if (useHeroImg) {
      lastDrawn = {kind: 'hero-knight', sword: false, shield: false};
      heroNode = h('img', {src: heroKnightUrl, alt: 'Equipped knight', class: 'ioWHeroImg'});
    } else {
      paintStage();
      heroNode = canvas;
    }

    const spriteMode = !useHeroImg && lastDrawn.kind === 'approved-knight';
    const badge = h('span', {class: 'ioWBadge' + (preview ? ' preview' : ''), text: preview ? 'Preview — Not Equipped' : 'Equipped'});

    const topBar = h('div', {class: 'ioWTopBar'},
      h('div', {class: 'ioWTitle'},
        h('h2', {text: ap.name ?? 'Wardrobe'}),
        h('span', {class: 'ioWStats'},
          h('span', {}, 'Weight ', h('b', {text: data.weight + '/' + data.limit})),
          h('span', {}, 'Gold ', h('b', {text: String(data.gold)})))),
      badge);

    const figured = lastDrawn.kind === 'approved-base-character' && !!bodyKit(ap);
    const viewBtns = (spriteMode || figured || (isKnight && heroKnightUrl && activeKit))
      ? h('div', {class: 'ioWViews', role: 'group', 'aria-label': 'Viewing angle'}, VIEW_OPTS.map(([k, label]) =>
          h('button', {type: 'button', class: view === k ? 'on' : '', 'aria-pressed': String(view === k), onclick: () => { view = k; render(); }, text: label})))
      : null;

    const clearBtn = preview
      ? h('button', {type: 'button', class: 'ioBtn', onclick: () => { preview = null; selected = null; render(); }, text: 'Clear preview'})
      : null;

    const bodyBtns = figured && Object.keys(B2D.kits).length > 1 ? h('div', {class: 'ioWViews', role: 'group', 'aria-label': 'Figure'}, [['man', 'Man'], ['woman', 'Woman']].map(([k, label]) =>
      h('button', {type: 'button', class: ap.figure === k ? 'on' : '', 'aria-pressed': String(ap.figure === k), onclick: () => { if (ap.figure !== k) act({action: 'figure', figure: k}, 'Changing figure'); }, text: label}))) : null;
    const subNote = figured ? (ap.heraldry?.house ? houseTitle(ap.heraldry.house) : '') + (lastDrawn.unlayeredEquipped?.length ? ' · not pictured: ' + lastDrawn.unlayeredEquipped.map(k => ap.worn[k]?.name).join(', ') : '')
      : isKnight && (useHeroImg || spriteMode)
      ? (ap.heraldry?.house ? `House ${houseName(ap.heraldry.house)}` : 'Armoured appearance')
      : lastDrawn.kind === 'approved-base-character'
        ? (lastDrawn.drawnLayers?.length ? `Base attire · ${lastDrawn.drawnLayers.length} layered` : 'Base attire')
        : lastDrawn.kind === 'approved-portrait'
          ? 'Portrait'
          : 'House Crest · Character art pending';

    const swatch = KINGDOM_SWATCH[ap.culture] ?? null;
    const realmBadge = swatch
      ? h('span', {class: 'ioWSubNote', title: swatch.note, style: {display: 'inline-flex', alignItems: 'center', gap: '5px'}},
          h('span', {'aria-hidden': 'true', style: {width: '9px', height: '9px', borderRadius: '999px', background: swatch.primary, border: `1px solid ${swatch.accent}`, display: 'inline-block'}}),
          ap.culture)
      : null;

    const leftCol = h('div', {class: 'ioWCol'}, LEFT_SLOTS.map(slotCard).filter(Boolean));
    const rightCol = h('div', {class: 'ioWCol'}, RIGHT_SLOTS.map(slotCard).filter(Boolean));
    const center = h('div', {class: 'ioWCenter', 'data-art-kind': lastDrawn.kind},
      h('div', {class: 'ioWHeroWrap'}, heroNode),
      h('div', {class: 'ioWCenterBar'}, viewBtns, bodyBtns, clearBtn, realmBadge, h('span', {class: 'ioWSubNote', text: subNote})));
    center.addEventListener('dragover', e => e.preventDefault());
    center.addEventListener('drop', e => { e.preventDefault(); const id = e.dataTransfer.getData('text/item'); if (id) act({action: 'wear', item: id}, 'Equipping'); });

    const arena = h('div', {class: 'ioWArena'}, leftCol, center, rightCol);

    const filterObj = FILTERS.find(f => f[0] === filter) ?? FILTERS[0];
    const sourceList = filter === 'market'
      ? data.catalogue.map(c => ({...c, id: 'buy:' + c.type, market: true}))
      : data.owned.filter(filterObj[2]);

    const filters = h('div', {class: 'ioWFilters', role: 'tablist', 'aria-label': 'Inventory categories'}, FILTERS.map(([k, label]) =>
      h('button', {type: 'button', role: 'tab', 'aria-selected': String(filter === k), class: filter === k ? 'on' : '', onclick: () => { filter = k; drawerCollapsed = false; selected = null; preview = null; render(); }, text: label === 'All' ? `All (${data.owned.length})` : label})));

    const toggleBtn = h('button', {type: 'button', class: 'ioWDrawerToggle', 'aria-expanded': String(!drawerCollapsed), onclick: () => { drawerCollapsed = !drawerCollapsed; render(); }, text: drawerCollapsed ? `Inventory (${data.owned.length})` : 'Hide'});

    const rail = h('div', {class: 'ioWRail'}, sourceList.length ? sourceList.map(it => {
      const isSel = selected?.id === it.id;
      const card = h('button', {type: 'button', class: 'ioWItem' + (isSel ? ' sel' : '') + (it.worn ? ' worn' : ''), 'aria-pressed': String(isSel), draggable: !it.market && !it.worn ? 'true' : null},
        h('span', {class: 'ioWItemHead'},
          h('span', {class: 'ic', 'aria-hidden': 'true'}, iconFor(it.type, it.slot)),
          h('strong', {text: it.name})),
        h('small', {text: (data.slots.find(s => s.slot === it.slot)?.label ?? it.slot) + (it.worn ? ' · Worn' : '') + (it.hands === 2 ? ' · 2H' : '')}),
        h('span', {class: 'ioChips'},
          it.protection ? chip('soldiers', it.protection, 'def') : null,
          it.weight ? chip('distance', it.weight, 'wt') : null,
          it.market ? chip('gold', it.price, 'g') : chip('day', (it.durability ?? 100) + '%', 'cond', (it.durability ?? 100) < 35 ? 'warn' : undefined)));
      card.onclick = () => { selected = it; preview = it.worn ? null : lookWith(it); render(); };
      card.addEventListener('dragstart', e => e.dataTransfer.setData('text/item', it.id));
      return card;
    }) : [h('p', {class: 'ioNote', style: {margin: '4px 0'}, text: filter === 'market' ? 'Nothing for sale.' : 'No items in this category yet.'})]);

    let detail = null;
    if (selected) {
      const it = selected, acts = h('div', {class: 'ioWDetailActs'});
      const compat = describeCompatibility(it, data);
      if (it.market) {
        acts.append(h('button', {type: 'button', class: 'ioBtn primary', disabled: compat.marketWhy || null, onclick: () => act({action: 'buy', type: it.type}, 'Buying ' + it.name), text: (own => (own ? 'Buy another · ' : 'Buy · ') + it.price + 'g' + (own ? ' (you own ' + own + ')' : ''))(data.owned.filter(o => o.type === it.type).length)}));
        if (compat.marketWhy) acts.append(h('span', {class: 'why', text: compat.marketWhy}));
      } else if (it.worn) {
        acts.append(h('button', {type: 'button', class: 'ioBtn', onclick: () => act({action: 'remove', slot: it.slot}, 'Removing ' + it.name), text: 'Remove'}));
      } else {
        acts.append(h('button', {type: 'button', class: 'ioBtn primary', disabled: it.why || null, onclick: () => act({action: 'wear', item: it.id}, 'Equipping ' + it.name), text: 'Equip'}));
        if (it.why) acts.append(h('span', {class: 'why', text: it.why}));
      }
      acts.append(h('button', {type: 'button', class: 'ioBtn', onclick: () => { selected = null; preview = null; render(); }, text: 'Close'}));
      const wtNote = !it.worn ? h('p', {class: 'ioWCmp'}, 'Projected weight: ', h('b', {class: compat.overWeight ? 'down' : 'up', text: `${compat.projectedWeight} / ${data.limit}`}), compat.conflict ? ` · ${compat.conflict}` : '') : null;
      detail = h('div', {class: 'ioWDetail', role: 'region', 'aria-label': it.name},
        h('div', {class: 'ioWDetailInfo'},
          h('strong', {text: it.name}),
          h('p', {text: 'Protection ' + it.protection + ' · Weight ' + it.weight + (it.hands === 2 ? ' · Two-handed' : '') + (it.heraldic ? ' · House arms' : '') + (preview ? ' · Preview' : '')}),
          cmp(it),
          wtNote),
        acts);
    }

    const drawer = h('div', {class: 'ioWDrawer' + (drawerCollapsed ? ' collapsed' : '')},
      h('div', {class: 'ioWDrawerHead'}, filters, toggleBtn),
      h('div', {class: 'ioWDrawerBody'}, rail, detail));

    host.replaceChildren(h('div', {class: 'ioWardrobe'}, topBar, arena, armsPanel(), drawer, h('p', {class: 'ioWStatus', 'aria-live': 'polite'})));
  }

  await load();
  return {reload: load, destroy: () => { document.removeEventListener('io:figure-ready', redraw); host.removeEventListener('keydown', onKeyDown); }};
}
