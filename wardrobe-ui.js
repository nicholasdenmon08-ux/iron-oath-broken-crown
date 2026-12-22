// Illustrated wardrobe and equipment (v0.40 Phase II; P0 stick-figure removal by Gravity).
// Styled in antique gold, steel, and dark leather for compact flyout presentation.
// Renders ONLY:
//   - Approved Delmont knight 2D sprites (#46: body + runtime heraldic tabard + independent sword/shield overlays)
//     when the authoritative look is a knight (plate, or mail with a helm).
//   - Approved character portrait image (when provided).
//   - Honest antique-gold heraldic crest medallion otherwise (never a stick figure, never a fake knight).
// Authoritative rule: committed appearance only changes after POST /wardrobe + GET /wardrobe succeed.
import {h, chip, stateBox, ensureStyles} from './ui-kit.js';
import {
  drawFigure,
  isKnightLook,
  loadKnight2DFromBase,
  classifyAppearanceLayers,
  K2D,
} from './paperdoll.js';

const css = `
.ioWardrobe{display:grid;grid-template-columns:minmax(244px,304px) 1fr;gap:14px;color:#ede1c8;background:linear-gradient(160deg,#1f1a15 0%,#14110e 100%);border:1px solid #8a6f3d;border-radius:10px;padding:12px;box-shadow:inset 0 1px 0 rgba(232,199,122,.22),0 10px 28px rgba(0,0,0,.45)}
.ioWStage{position:relative;background:radial-gradient(ellipse at 50% 34%,#493c2b 0%,#221d17 56%,#120f0c 100%);border:1px solid #a08249;border-radius:9px;padding:12px 10px 10px;display:flex;flex-direction:column;align-items:center;gap:8px;box-shadow:inset 0 0 26px rgba(0,0,0,.58),inset 0 1px 0 rgba(255,228,164,.22)}
.ioWStage canvas{width:100%;max-width:252px;height:auto;image-rendering:auto;filter:drop-shadow(0 8px 14px rgba(0,0,0,.5))}
.ioWBadge{font:600 .69rem/1.2 Georgia,serif;letter-spacing:.08em;text-transform:uppercase;padding:3px 10px;border-radius:999px;border:1px solid #b89143;background:rgba(44,34,20,.92);color:#f3d893;text-align:center}
.ioWBadge.preview{border-color:#e5b957;background:rgba(88,60,18,.96);color:#fff4d0}
.ioWViews{display:flex;gap:5px;justify-content:center}
.ioWViews button{font:600 .72rem/1 Georgia,serif;padding:5px 10px;min-height:auto;background:#241e18;color:#d9c7a3;border:1px solid #6b593c;border-radius:5px;cursor:pointer}
.ioWViews button.on{border-color:#e0b557;color:#fff6e3;background:linear-gradient(180deg,#3f3222,#292116)}
.ioWLayerNote{margin:0;font-size:.71rem;line-height:1.35;color:#c2ae89;text-align:center}
.ioWLayerTags{display:flex;flex-wrap:wrap;justify-content:center;gap:4px}
.ioWTag{font-size:.66rem;padding:2px 7px;border-radius:999px;border:1px solid #69573b;background:rgba(28,23,18,.88);color:#d7c5a1}
.ioWTag.live{border-color:#7ea16b;color:#cce8bd}
.ioWTag.fused{border-color:#8a6b3e;color:#ebd199}
.ioWSummary{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;margin:0 0 8px;padding:6px 9px;background:rgba(28,23,18,.82);border:1px solid #594a33;border-radius:7px;font-size:.82rem;color:#d8c6a5}
.ioWSummary b{color:#f0d48a;font-weight:600}
.ioWSlots{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:6px;margin-bottom:10px}
.ioWSlot{border:1px dashed #69573b;border-radius:7px;padding:6px 8px;min-height:48px;background:linear-gradient(180deg,#221d18,#191511);font-size:.8rem;transition:border-color .15s,background .15s}
.ioWSlot small{display:block;color:#b89c6a;text-transform:uppercase;letter-spacing:.06em;font-size:.62rem;font-weight:600}
.ioWSlot .name{display:block;color:#f1e4ca;line-height:1.25;margin-top:1px}
.ioWSlot.filled{border-style:solid;border-color:#9e814b;box-shadow:inset 0 1px 0 rgba(235,204,132,.16)}
.ioWSlot.drop{border-color:#e5b95c;background:#33281a}
.ioWSlot button{display:block;width:fit-content;margin-top:6px;font-size:.7rem;padding:2px 8px;min-height:auto;background:#261f18;color:#e0c078;border:1px solid #6e5b3d;border-radius:4px;cursor:pointer}
.ioWTabs{display:flex;gap:6px;margin:4px 0 8px}
.ioWTabs button{background:#241e18;color:#d9c7a3;border:1px solid #635238;border-radius:6px;padding:6px 12px;min-height:auto;cursor:pointer;font-family:Georgia,serif}
.ioWTabs button.on{border-color:#d4a93a;color:#fff6e3;background:linear-gradient(180deg,#3d3121,#2a2217)}
.ioWGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(144px,1fr));gap:7px}
.ioWItem{display:flex;flex-direction:column;align-items:stretch;gap:4px;text-align:left;background:linear-gradient(180deg,#25201b,#1c1814);border:1px solid #574934;border-radius:7px;padding:8px;color:#ede1c8;cursor:pointer;font:inherit;min-height:auto;transition:border-color .15s,box-shadow .15s}
.ioWItem:hover{border-color:#9e814b}
.ioWItem.sel{border-color:#e0b557;box-shadow:inset 0 0 0 1px #e0b557,0 2px 8px rgba(0,0,0,.35)}
.ioWItem.worn{background:linear-gradient(180deg,#2f281f,#231e17);border-color:#8f7442}
.ioWItem strong{font-family:Georgia,serif;font-size:.92rem;color:#f4ead5}
.ioWItem small{color:#b6a27e;font-size:.76rem}
.ioWItem .ioChips{margin:0;gap:4px}.ioWItem .ioChip{padding:2px 6px;font-size:.74rem}
.ioWDetail{margin-top:10px;padding:10px;border:1px solid #8a6f3d;border-radius:8px;background:linear-gradient(180deg,#241e18,#1a1612)}
.ioWDetail .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center}
.ioWDetail .why{color:#f2b6a6;font-size:.84rem}
.ioWCmp{font-size:.83rem;color:#d6c5a3}.ioWCmp b.up{color:#a1d89c}.ioWCmp b.down{color:#f2a591}
.ioWStage button:focus-visible,.ioWSlot button:focus-visible,.ioWTabs button:focus-visible,.ioWItem:focus-visible,.ioWDetail button:focus-visible{outline:2px solid #f0c969;outline-offset:2px}
@media (max-width:899px){.ioWardrobe{grid-template-columns:1fr;padding:10px;gap:10px}.ioWStage canvas{max-width:210px}.ioWSlots{grid-template-columns:repeat(2,minmax(0,1fr))}.ioWGrid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (prefers-reduced-motion:reduce){.ioWSlot,.ioWItem{transition:none}}`;

const VIEW_OPTS = [['front', 'Front'], ['3q', '3/4'], ['side', 'Side']];

export async function mountWardrobe(host, {api, onChanged, knightKit = null, knightBaseUrl = null, portraitUrl = null, assetLayers = null, showDevAnims = false} = {}) {
  ensureStyles();
  if (!document.getElementById('ioWardrobeCss')) document.head.append(h('style', {id: 'ioWardrobeCss', text: css}));
  const call = api ?? window.api;
  host.replaceChildren(stateBox('loading', 'Opening your chests…'));

  let activeKit = knightKit ?? (K2D.ok ? K2D.kit : null);
  let portraitImg = null;
  let data, view = '3q', tab = 'owned', selected = null, preview = null, lastDrawn = {kind: 'crest-fallback'};

  if (!activeKit && knightBaseUrl) {
    const res = await loadKnight2DFromBase(knightBaseUrl, {verifyHashes: true});
    if (res.ok) activeKit = res.kit;
  }
  if (portraitUrl && typeof Image === 'function') {
    portraitImg = await new Promise(resolve => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = portraitUrl;
    });
  }

  const canvas = h('canvas', {width: 280, height: 340, role: 'img', 'aria-label': 'Your character appearance'});
  const ctx = canvas.getContext('2d');

  function paintStage() {
    const ap = preview ?? data?.appearance;
    if (!ap) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const useKnight = !!activeKit && isKnightLook(ap);
    lastDrawn = drawFigure(ctx, ap, {
      anim: 'idle',
      t: 0,
      x: canvas.width / 2,
      y: useKnight ? 318 : 276,
      scale: useKnight ? 2.8 : 2.1,
      view,
      knightKit: activeKit,
      portrait: portraitImg,
    });
  }

  const lookWith = item => {
    if (!item || !data) return null;
    const ap = structuredClone(data.appearance), t = data.catalogue.find(c => c.type === item.type);
    if (!t) return null;
    ap.worn[t.slot] = {type: item.type, name: t.name, part: t.look.part, mat: t.look.mat, heraldic: t.heraldic, hands: t.hands};
    if (t.hands === 2) delete ap.worn.off;
    return ap;
  };

  async function load() {
    try { data = await call('/wardrobe'); } catch (e) { host.replaceChildren(stateBox('error', e.message, load)); return; }
    preview = null;
    selected = null;
    render();
  }

  async function act(body, label) {
    const status = host.querySelector('.ioWStatus');
    try {
      if (status) status.textContent = label + '…';
      await call('/wardrobe', body);
      await load();
      window.dispatchEvent(new CustomEvent('io:appearance-changed'));
      onChanged?.();
      const after = host.querySelector('.ioWStatus');
      if (after) after.textContent = label + ' — done.';
    } catch (e) {
      if (status) status.textContent = e.message;
    }
  }

  function cmp(item) {
    const cur = data.owned.find(o => o.worn && o.slot === item.slot);
    if (!cur || cur.id === item.id) return null;
    const d = (a, b, inv) => {
      const x = Math.round((a - b) * 10) / 10;
      return x === 0 ? h('b', {text: '±0'}) : h('b', {class: (x > 0) !== !!inv ? 'up' : 'down', text: (x > 0 ? '+' : '') + x});
    };
    return h('p', {class: 'ioWCmp'}, 'Compared with your ' + cur.name + ': protection ', d(item.protection, cur.protection), ', weight ', d(item.weight, cur.weight, true));
  }

  function onKeyDown(e) {
    if (e.key === 'Escape' && (selected || preview)) {
      selected = null;
      preview = null;
      render();
    }
  }
  host.addEventListener('keydown', onKeyDown);

  function render() {
    paintStage();
    const ap = preview ?? data.appearance;
    const knightShown = lastDrawn.kind === 'approved-knight';
    const layerAudit = classifyAppearanceLayers(ap, {assetLayers, knightActive: knightShown});
    const fusedBlocked = Object.values(layerAudit).filter(x => x.mode === 'fused-blocked').length;

    const stageBadge = h('span', {
      class: 'ioWBadge' + (preview ? ' preview' : ''),
      text: preview ? 'Preview only — not equipped' : 'Equipped appearance',
    });

    const viewBtns = knightShown
      ? h('div', {class: 'ioWViews', role: 'group', 'aria-label': 'Knight viewing angle'}, VIEW_OPTS.map(([k, label]) =>
          h('button', {type: 'button', class: view === k ? 'on' : '', 'aria-pressed': String(view === k), onclick: () => { view = k; render(); }, text: label})))
      : null;

    const tags = knightShown
      ? h('div', {class: 'ioWLayerTags'},
          h('span', {class: 'ioWTag live', text: lastDrawn.sword ? 'Sword layer: ON' : 'Sword layer: OFF'}),
          h('span', {class: 'ioWTag live', text: lastDrawn.shield ? 'Shield layer: ON' : 'Shield layer: OFF'}),
          h('span', {class: 'ioWTag fused', text: 'Body/helm: fused'}))
      : null;

    const captionText = knightShown
      ? `Approved Delmont knight · house arms on tabard · sword & shield toggle independently; body/helm are fused${fusedBlocked ? ` (${fusedBlocked} blocked)` : ''}.`
      : lastDrawn.kind === 'approved-portrait'
        ? 'Approved portrait fallback · no modular civilian wardrobe layers yet; all equipped items remain tracked authoritatively.'
        : 'Heraldic crest fallback · approved Delmont knight appears in plate or mail + helm; no stick-figure placeholder used.';

    const clearPreviewBtn = preview
      ? h('button', {type: 'button', class: 'ioBtn', onclick: () => { preview = null; selected = null; render(); }, text: 'Clear preview'})
      : null;

    const stage = h('div', {class: 'ioWStage', 'data-art-kind': lastDrawn.kind, 'data-show-dev-anims': String(showDevAnims)},
      stageBadge, canvas, viewBtns, tags, clearPreviewBtn, h('p', {class: 'ioWLayerNote', text: captionText}));
    stage.addEventListener('dragover', e => e.preventDefault());
    stage.addEventListener('drop', e => { e.preventDefault(); const id = e.dataTransfer.getData('text/item'); if (id) act({action: 'wear', item: id}, 'Putting it on'); });

    const slots = h('div', {class: 'ioWSlots'}, data.slots.map(s => {
      const item = data.owned.find(o => o.id === s.item);
      const box = h('div', {class: 'ioWSlot' + (item ? ' filled' : ''), 'data-slot': s.slot},
        h('small', {text: s.label}),
        item ? h('span', {class: 'name', text: item.name}) : h('span', {class: 'name', style: {color: '#88795f'}, text: 'empty'}),
        item ? h('button', {type: 'button', onclick: () => act({action: 'remove', slot: s.slot}, 'Taking off ' + item.name), text: 'Take off'}) : null);
      box.addEventListener('dragover', e => { e.preventDefault(); box.classList.add('drop'); });
      box.addEventListener('dragleave', () => box.classList.remove('drop'));
      box.addEventListener('drop', e => { e.preventDefault(); box.classList.remove('drop'); const id = e.dataTransfer.getData('text/item'); if (id) act({action: 'wear', item: id}, 'Putting it on'); });
      return box;
    }));

    const tabs = h('div', {class: 'ioWTabs', role: 'tablist'}, [['owned', 'Your belongings (' + data.owned.length + ')'], ['market', 'Market']].map(([k, label]) =>
      h('button', {type: 'button', role: 'tab', 'aria-selected': String(tab === k), class: tab === k ? 'on' : '', onclick: () => { tab = k; selected = null; preview = null; render(); }, text: label})));

    const list = tab === 'owned' ? data.owned : data.catalogue.map(c => ({...c, id: 'buy:' + c.type, market: true}));
    const grid = h('div', {class: 'ioWGrid'}, list.length ? list.map(it => {
      const isSel = selected?.id === it.id;
      const card = h('button', {type: 'button', class: 'ioWItem' + (isSel ? ' sel' : '') + (it.worn ? ' worn' : ''), 'aria-pressed': String(isSel), draggable: !it.market && !it.worn ? 'true' : null},
        h('strong', {text: it.name}),
        h('small', {text: (data.slots.find(s => s.slot === it.slot)?.label ?? it.slot) + (it.worn ? ' · worn' : '') + (it.hands === 2 ? ' · two hands' : '')}),
        h('span', {class: 'ioChips'},
          it.protection ? chip('soldiers', it.protection, 'protection') : null,
          it.weight ? chip('distance', it.weight, 'weight') : null,
          it.market ? chip('gold', it.price, 'gold') : chip('day', (it.durability ?? 100) + '%', 'condition', (it.durability ?? 100) < 35 ? 'warn' : undefined)));
      card.onclick = () => { selected = it; preview = it.worn ? null : lookWith(it); render(); };
      card.addEventListener('dragstart', e => e.dataTransfer.setData('text/item', it.id));
      return card;
    }) : [h('p', {class: 'ioNote', text: 'Nothing here yet. The market sells clothing, armour and arms for gold.'})]);

    let detail = null;
    if (selected) {
      const it = selected, row = h('div', {class: 'row'});
      const isFusedNote = knightShown && layerAudit[it.slot]?.mode === 'fused-read-only';
      if (it.market) {
        const why = !data.market ? 'You must be at a market, not on the road' : data.gold < it.price ? 'You have ' + data.gold + ' gold' : null;
        row.append(h('button', {type: 'button', class: 'ioBtn primary', disabled: why || null, onclick: () => act({action: 'buy', type: it.type}, 'Buying ' + it.name), text: 'Buy for ' + it.price + ' gold'}));
        if (why) row.append(h('span', {class: 'why', text: why}));
      } else if (it.worn) {
        row.append(h('button', {type: 'button', class: 'ioBtn', onclick: () => act({action: 'remove', slot: it.slot}, 'Taking off ' + it.name), text: 'Take off'}));
      } else {
        row.append(h('button', {type: 'button', class: 'ioBtn primary', disabled: it.why || null, onclick: () => act({action: 'wear', item: it.id}, 'Putting on ' + it.name), text: 'Wear'}));
        if (it.why) row.append(h('span', {class: 'why', text: it.why}));
      }
      row.append(h('button', {type: 'button', class: 'ioBtn', onclick: () => { selected = null; preview = null; render(); }, text: 'Close'}));
      detail = h('div', {class: 'ioWDetail', role: 'region', 'aria-label': it.name + ' details'},
        h('strong', {text: it.name}),
        h('p', {class: 'ioNote', text: 'Protection ' + it.protection + ' · weight ' + it.weight + (it.hands === 2 ? ' · needs both hands' : '') + (it.heraldic ? ' · bears your arms' : '') + (preview ? ' · preview only (not saved)' : '') + (isFusedNote ? ' · fused on knight sprite (tracked authoritatively)' : '')}),
        cmp(it),
        row);
    }

    const summary = h('div', {class: 'ioWSummary'},
      h('span', {}, 'Carrying ', h('b', {text: data.weight + ' / ' + data.limit}), ' weight'),
      h('span', {}, 'Treasury ', h('b', {text: data.gold + ' gold'})));
    const side = h('div', {}, summary, slots, tabs, grid, detail, h('p', {class: 'ioWStatus ioNote', 'aria-live': 'polite'}));
    host.replaceChildren(h('div', {class: 'ioWardrobe'}, stage, side));
  }

  await load();
  return {reload: load, destroy: () => { host.removeEventListener('keydown', onKeyDown); }};
}
