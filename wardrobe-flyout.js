// Map-first quick wardrobe flyout (lane #53, Gravity half; coordinates with Claude's window.IronShell hook).
// Designed to dock over the live atlas/travel map without navigating away or remounting the map:
//   - Collapsed: heraldic shield button with compact weight badge.
//   - Expanded quick panel: desktop right dock / mobile compact bottom sheet showing current character
//     (approved knight, portrait, or crest — never stick figures), key weapon/armour slots, weight, gold,
//     and quick inventory button to expand the full V2 wardrobe as a temporary overlay.
//   - Opening, closing, or previewing NEVER pauses the game clock or mutates server state.
//   - Uses optional shell.saveView() / shell.restoreView() hooks (window.IronShell) when provided.
import {h, stateBox, ensureStyles} from './ui-kit.js';
import {drawFigure, isKnightLook, loadKnight2DFromBase, loadBaseCharacterFromBase, K2D, B2D} from './paperdoll.js';
import {mountWardrobe} from './wardrobe-ui.js';

export const SLOT_ICONS = {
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

const QUICK_SLOTS = ['head', 'torso', 'main', 'off', 'cloak', 'mount'];

const formatHouse = house => {
  const s = String(house ?? '').trim();
  if (!s) return '';
  if (s.toLowerCase() === 'mcray') return 'McCray';
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const css = `
.ioFlyRoot,.ioFlyRoot *,.ioFlyBackdrop,.ioFlyBackdrop *{box-sizing:border-box}
.ioFlyRoot{position:fixed;right:14px;bottom:18px;z-index:840;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;color:#f0e4ca;pointer-events:none}
.ioFlyRoot>*{pointer-events:auto}
.ioFlyBtn{display:inline-flex;align-items:center;gap:8px;padding:7px 11px;border-radius:999px;border:1px solid #b59148;background:linear-gradient(180deg,rgba(44,34,22,.96),rgba(22,18,13,.96));color:#f5df9c;box-shadow:0 8px 22px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,229,165,.22);cursor:pointer;font:600 .78rem/1 Georgia,serif}
.ioFlyBtn:hover{border-color:#ebb954}
.ioFlyBtn svg{width:20px;height:20px;color:#e8c46e}
.ioFlyWt{font:600 .72rem/1 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;color:#d6c39c;padding:2px 6px;border-radius:999px;background:rgba(16,13,10,.78);border:1px solid rgba(155,123,62,.45)}
.ioFlyPanel{box-sizing:border-box;width:min(296px,calc(100vw - 28px));max-height:min(420px,calc(100vh - 136px));overflow:auto;border-radius:11px;border:1px solid #9d7e45;background:radial-gradient(ellipse at 50% 10%,#2d241a,#17130f 64%,#100d0a);box-shadow:0 16px 38px rgba(0,0,0,.68),inset 0 1px 0 rgba(255,229,165,.2);padding:11px;display:flex;flex-direction:column;gap:9px}
.ioFlyHead{display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid rgba(157,126,69,.32);padding-bottom:6px}
.ioFlyHead b{font:700 .92rem/1.15 Georgia,serif;color:#f6df9d}
.ioFlyHead small{display:block;font-size:.7rem;color:#baa47d}
.ioFlyClose{background:none;border:1px solid #6b5739;color:#e0c37f;border-radius:6px;padding:3px 8px;min-height:auto;cursor:pointer;font-size:.78rem}
.ioFlyHero{display:flex;align-items:center;gap:10px}
.ioFlyFig{width:84px;height:104px;flex:0 0 84px;border-radius:8px;background:radial-gradient(ellipse at 50% 42%,rgba(196,154,74,.16),rgba(18,14,11,.85));border:1px solid rgba(157,126,69,.48);display:grid;place-items:center;overflow:hidden}
.ioFlyFig canvas{width:84px;height:104px}
.ioFlyMeta{display:flex;flex-direction:column;gap:4px;font-size:.78rem;color:#d6c49f;min-width:0}
.ioFlyMeta b{color:#f2d487}
.ioFlySlots{display:grid;grid-template-columns:1fr 1fr;gap:5px}
.ioFlySlot{display:flex;align-items:center;gap:6px;padding:5px 7px;border-radius:6px;border:1px dashed #5d4c33;background:rgba(28,23,18,.88);min-width:0}
.ioFlySlot.filled{border-style:solid;border-color:#987a43}
.ioFlySlot svg{width:16px;height:16px;flex:0 0 16px;color:#dfb863}
.ioFlySlot span{font-size:.7rem;color:#f0e3c9;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ioFlySlot span.empty{color:#7f7058;font-style:italic}
.ioFlyExpand{width:100%;padding:8px 10px;border-radius:7px;border:1px solid #c9a14e;background:linear-gradient(180deg,#4a3920,#2e2313);color:#fff2cc;font:600 .8rem/1 Georgia,serif;cursor:pointer}
.ioFlyExpand:hover{border-color:#f0c969}
.ioFlyBackdrop{position:fixed;inset:0;z-index:920;background:rgba(8,6,4,.76);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto}
.ioFlyModal{box-sizing:border-box;position:relative;width:100%;max-width:1080px;max-height:94vh;overflow:auto;display:flex;flex-direction:column;gap:8px}
.ioFlyModalBar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:6px 10px;border-radius:8px;border:1px solid rgba(168,134,69,.55);background:linear-gradient(180deg,rgba(42,33,22,.96),rgba(24,19,14,.96))}
.ioFlyModalTitle{font:700 .8rem/1.1 Georgia,serif;letter-spacing:.05em;text-transform:uppercase;color:#d9be82}
.ioFlyModalClose{flex:0 0 auto;background:#241d15;border:1px solid #a88645;color:#f5df9c;border-radius:6px;padding:5px 11px;min-height:auto;cursor:pointer;font:600 .78rem/1 Georgia,serif;white-space:nowrap}
.ioFlyModalClose:hover{border-color:#f0c969}
.ioFlyRoot button:focus-visible,.ioFlyBackdrop button:focus-visible{outline:2px solid #f0c969;outline-offset:2px}
@media (max-width:899px){
  .ioFlyRoot{right:10px;left:auto;bottom:14px}
  .ioFlyRoot.open{left:10px;right:10px;bottom:10px}
  .ioFlyBtn,.ioFlyClose,.ioFlyExpand,.ioFlyModalClose{min-height:44px}
  .ioFlyClose{min-width:44px;display:inline-flex;align-items:center;justify-content:center}
  .ioFlyMeta{font-size:.875rem}
  .ioFlyHead small,.ioFlySlot span{font-size:.72rem}
  .ioFlyPanel{box-sizing:border-box;width:100%;max-width:100%;max-height:min(56vh,calc(100dvh - 110px));border-radius:12px}
  .ioFlyBackdrop{padding:8px;align-items:flex-end}
  .ioFlyModal{max-height:92vh;max-height:92dvh}
  .ioFlyModalBar{padding:6px 8px}
}`;

function svgNode(markup) {
  const wrap = document.createElement('span');
  wrap.innerHTML = markup;
  wrap.style.display = 'inline-flex';
  wrap.setAttribute('aria-hidden', 'true');
  return wrap;
}

// Mount the collapsed heraldic shield flyout over the active map/gameplay shell.
// Returns controller {open(), close(), openFull(), closeFull(), reload(), destroy(), isOpen(), isFullOpen()}.
export function mountWardrobeFlyout(host, {
  api,
  shell = null,
  knightKit = null,
  knightBaseUrl = null,
  baseKit = null,
  baseCharUrl = null,
  heroKnightUrl = null,
  portraitUrl = null,
  allowTestOnlyProps = false,
  onChanged = null,
} = {}) {
  ensureStyles();
  if (!document.getElementById('ioWardrobeFlyoutCss')) document.head.append(h('style', {id: 'ioWardrobeFlyoutCss', text: css}));
  const call = api ?? window.api;
  const activeShell = () => shell ?? globalThis.IronShell ?? null;

  let open = false;
  let fullOpen = false;
  let data = null;
  let loading = false;
  let activeKit = knightKit ?? (K2D.ok ? K2D.kit : null);
  let activeBaseKit = baseKit ?? (B2D.ok ? B2D.kit : null);
  let portraitImg = null;
  let backdrop = null;
  let fullCtrl = null;
  let savedView = null;

  const root = h('div', {class: 'ioFlyRoot', 'data-wardrobe-flyout': '1'});
  host.append(root);

  async function ensureAssets() {
    if (!activeKit && knightBaseUrl) {
      const r = await loadKnight2DFromBase(knightBaseUrl, {verifyHashes: true});
      if (r.ok) activeKit = r.kit;
    }
    if (!activeBaseKit && baseCharUrl) {
      const br = await loadBaseCharacterFromBase(baseCharUrl, {verifyHashes: true});
      if (br.ok) activeBaseKit = br.kit;
    }
    if (portraitUrl && !portraitImg && typeof Image === 'function') {
      portraitImg = await new Promise(resolve => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = portraitUrl;
      });
    }
  }

  async function fetchReadOnly() {
    if (loading) return;
    loading = true;
    try {
      await ensureAssets();
      data = await call('/wardrobe');
    } finally {
      loading = false;
    }
  }

  function renderCollapsed() {
    root.classList.remove('open');
    const wt = data ? `${data.weight}/${data.limit}` : '—';
    const btn = h('button', {type: 'button', class: 'ioFlyBtn', 'aria-expanded': 'false', 'aria-label': `Open quick wardrobe (${wt} weight)`, onclick: () => openPanel()},
      svgNode(SLOT_ICONS.off),
      h('span', {text: 'Gear'}),
      h('span', {class: 'ioFlyWt', text: wt}));
    root.replaceChildren(btn);
  }

  function renderPanel() {
    root.classList.add('open');
    if (!data) {
      root.replaceChildren(h('div', {class: 'ioFlyPanel', role: 'dialog', 'aria-label': 'Quick wardrobe'},
        h('div', {class: 'ioFlyHead'}, h('b', {text: 'Wardrobe'}), h('button', {type: 'button', class: 'ioFlyClose', onclick: closePanel, text: 'Close'})),
        stateBox('loading', 'Checking gear…')));
      return;
    }
    const ap = data.appearance ?? {};
    const figCv = h('canvas', {width: 168, height: 208, role: 'img', 'aria-label': ap.name ?? 'Character'});
    const fctx = figCv.getContext('2d');
    const useK = !!activeKit && isKnightLook(ap);
    const useB = !useK && !!activeBaseKit;
    drawFigure(fctx, ap, {anim: 'idle', t: 0, x: 84, y: (useK || useB) ? 196 : 170, scale: (useK || useB) ? 1.72 : 1.28, view: '3q', knightKit: activeKit, baseKit: activeBaseKit, portrait: portraitImg, allowTestOnlyProps});

    const house = formatHouse(ap.heraldry?.house);
    const slotGrid = h('div', {class: 'ioFlySlots'}, QUICK_SLOTS.map(slotName => {
      const s = data.slots.find(x => x.slot === slotName);
      const item = s ? data.owned.find(o => o.id === s.item) : null;
      return h('div', {class: 'ioFlySlot' + (item ? ' filled' : ''), title: (s?.label ?? slotName) + (item ? ': ' + item.name : ': empty')},
        svgNode(SLOT_ICONS[slotName] ?? SLOT_ICONS.accessory),
        h('span', {class: item ? '' : 'empty', text: item ? item.name : (s?.label ?? slotName)}));
    }));

    const panel = h('div', {class: 'ioFlyPanel', role: 'dialog', 'aria-label': 'Quick wardrobe'},
      h('div', {class: 'ioFlyHead'},
        h('div', {},
          h('b', {text: ap.name ?? 'Wardrobe'}),
          house ? h('small', {text: `House ${house}`}) : null),
        h('button', {type: 'button', class: 'ioFlyClose', 'aria-label': 'Close quick wardrobe', onclick: closePanel, text: 'Close'})),
      h('div', {class: 'ioFlyHero'},
        h('div', {class: 'ioFlyFig'}, figCv),
        h('div', {class: 'ioFlyMeta'},
          h('span', {}, 'Weight ', h('b', {text: `${data.weight} / ${data.limit}`})),
          h('span', {}, 'Gold ', h('b', {text: String(data.gold)})),
          h('span', {text: `${data.owned.length} items carried`}))),
      slotGrid,
      h('button', {type: 'button', class: 'ioFlyExpand', onclick: () => openFull(), text: 'Open Full Wardrobe'}));
    root.replaceChildren(panel);
  }

  async function openPanel() {
    if (!open) {
      open = true;
      savedView = activeShell()?.saveView?.() ?? savedView;
    }
    renderPanel();
    await fetchReadOnly().catch(() => {});
    if (open) renderPanel();
  }

  function closePanel() {
    open = false;
    closeFull();
    renderCollapsed();
    if (savedView !== null) {
      activeShell()?.restoreView?.(savedView);
      savedView = null;
    }
  }

  async function openFull() {
    if (fullOpen) return;
    fullOpen = true;
    if (savedView === null) savedView = activeShell()?.saveView?.() ?? null;
    const modal = h('div', {class: 'ioFlyModal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Full Wardrobe'});
    const bodyHost = h('div', {});
    const closeBtn = h('button', {type: 'button', class: 'ioFlyModalClose', onclick: closeFull, text: 'Return to Map'});
    const modalBar = h('div', {class: 'ioFlyModalBar'},
      h('span', {class: 'ioFlyModalTitle', text: 'Wardrobe'}),
      closeBtn);
    modal.append(modalBar, bodyHost);
    backdrop = h('div', {class: 'ioFlyBackdrop'}, modal);
    backdrop.addEventListener('click', e => { if (e.target === backdrop) closeFull(); });
    document.body.append(backdrop);
    fullCtrl = await mountWardrobe(bodyHost, {
      api: call,
      knightKit: activeKit,
      knightBaseUrl,
      baseKit: activeBaseKit,
      baseCharUrl,
      heroKnightUrl,
      portraitUrl,
      allowTestOnlyProps,
      onChanged: async () => {
        await fetchReadOnly().catch(() => {});
        if (open) renderPanel();
        onChanged?.();
      },
    });
  }

  function closeFull() {
    if (!fullOpen) return;
    fullOpen = false;
    fullCtrl?.destroy?.();
    fullCtrl = null;
    backdrop?.remove();
    backdrop = null;
    if (!open && savedView !== null) {
      activeShell()?.restoreView?.(savedView);
      savedView = null;
    }
  }

  function onKey(e) {
    if (e.key === 'Escape') {
      if (fullOpen) closeFull();
      else if (open) closePanel();
    }
  }
  document.addEventListener('keydown', onKey);

  // Initial read-only weight fetch (never pauses or mutates game state).
  renderCollapsed();
  fetchReadOnly().then(() => { if (!open) renderCollapsed(); }).catch(() => {});

  return {
    open: openPanel,
    close: closePanel,
    openFull,
    closeFull,
    reload: async () => { await fetchReadOnly().catch(() => {}); if (open) renderPanel(); else renderCollapsed(); },
    isOpen: () => open,
    isFullOpen: () => fullOpen,
    destroy: () => {
      closeFull();
      document.removeEventListener('keydown', onKey);
      root.remove();
    },
  };
}
