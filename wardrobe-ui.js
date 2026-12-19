// Illustrated inventory and equipment (v0.40 Phase II, workstream C). Full-body animated preview, equipment
// slots, owned items with comparison, market purchases. Desktop: drag an item onto the figure or a slot.
// Phones: tap an item, then "Wear". The figure only changes after the server confirms (GET /wardrobe again).
// Figures are temporary development art (paperdoll.js DEV_ART) and say so on screen.
import {h, chip, stateBox, ensureStyles} from './ui-kit.js';
import {drawFigure, FRAME, ANIMS, DEV_ART} from './paperdoll.js';

const css = `
.ioWardrobe{display:grid;grid-template-columns:minmax(220px,300px) 1fr;gap:16px;color:#e6d8ba}
.ioWStage{background:radial-gradient(circle at 50% 35%,#3a332b,#1d1a17);border:1px solid #6f6046;border-radius:10px;padding:10px;display:flex;flex-direction:column;align-items:center;gap:8px}
.ioWStage canvas{width:100%;max-width:260px;image-rendering:auto}
.ioWAnims{display:flex;flex-wrap:wrap;gap:4px;justify-content:center}.ioWAnims button{font-size:.78rem;padding:4px 8px;min-height:auto;background:#2a2622;color:#d9c7a3;border:1px solid #5d5040;border-radius:5px}
.ioWAnims button.on{border-color:#c9aa71;color:#fff6e3}
.ioWDev{font-size:.72rem;color:#a99677;text-align:center}
.ioWSlots{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:6px;margin-bottom:12px}
.ioWSlot{border:1px dashed #5d5040;border-radius:7px;padding:6px 8px;min-height:48px;background:#1c1a17;font-size:.82rem}
.ioWSlot small{display:block;color:#a99677;text-transform:uppercase;letter-spacing:.05em;font-size:.66rem}
.ioWSlot.filled{border-style:solid;border-color:#8e7954}.ioWSlot.drop{border-color:#d9a441;background:#2c261d}
.ioWSlot button{margin-top:4px;font-size:.72rem;padding:2px 6px;min-height:auto;background:none;color:#c9aa71;border:1px solid #5d5040;border-radius:4px}
.ioWTabs{display:flex;gap:6px;margin:4px 0 8px}.ioWTabs button{background:#2a2622;color:#d9c7a3;border:1px solid #5d5040;border-radius:6px;padding:6px 12px;min-height:auto}.ioWTabs button.on{border-color:#c9aa71;color:#fff6e3}
.ioWGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.ioWItem{display:flex;flex-direction:column;align-items:stretch;gap:4px;text-align:left;background:#211e1b;border:1px solid #4f4535;border-radius:8px;padding:8px;color:#e6d8ba;cursor:pointer;font:inherit;min-height:auto}
.ioWItem.sel{border-color:#c9aa71;box-shadow:inset 0 0 0 1px #c9aa71}.ioWItem.worn{background:#2a2620}
.ioWItem strong{font-family:Georgia,serif;font-size:.95rem}.ioWItem small{color:#a99677}
.ioWItem .ioChips{margin:0;gap:4px}.ioWItem .ioChip{padding:2px 6px;font-size:.76rem}
.ioWDetail{margin-top:10px;padding:10px;border:1px solid #5d5040;border-radius:8px;background:#1c1a17}
.ioWDetail .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
.ioWDetail .why{color:#f0b6a8;font-size:.86rem}
.ioWCmp{font-size:.85rem;color:#cdbd9c}.ioWCmp b.up{color:#9fd39a}.ioWCmp b.down{color:#f0a38f}
@media (max-width:899px){.ioWardrobe{grid-template-columns:1fr}.ioWStage canvas{max-width:200px}}`;

export async function mountWardrobe(host, {api, onChanged} = {}) {
  ensureStyles();
  if (!document.getElementById('ioWardrobeCss')) document.head.append(h('style', {id: 'ioWardrobeCss', text: css}));
  const call = api ?? window.api;
  host.replaceChildren(stateBox('loading', 'Opening your chests…'));
  let data, anim = 'idle', tab = 'owned', selected = null, preview = null, raf = 0, t0 = performance.now();
  const canvas = h('canvas', {width: FRAME.w * 2, height: FRAME.h * 2, role: 'img', 'aria-label': 'Your character'});
  const ctx = canvas.getContext('2d');
  const loop = now => {
    if (!canvas.isConnected) { cancelAnimationFrame(raf); return; } // no leaked animation loops when the page changes
    const ap = preview ?? data?.appearance; if (ap) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const n = ANIMS[anim], t = ((now - t0) / (n * 110)) % 1;
      drawFigure(ctx, ap, {anim, t: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : t, x: canvas.width / 2, y: anim === 'mounted' ? 240 : 236, scale: 2});
    }
    raf = requestAnimationFrame(loop);
  };
  const lookWith = item => { // preview: the current appearance with one item swapped in (client-side only, not saved)
    if (!item || !data) return null;
    const ap = structuredClone(data.appearance), t = data.catalogue.find(c => c.type === item.type);
    ap.worn[t.slot] = {type: item.type, name: t.name, part: t.look.part, mat: t.look.mat, heraldic: t.heraldic, hands: t.hands};
    if (t.hands === 2) delete ap.worn.off;
    return ap;
  };
  async function load() {
    try { data = await call('/wardrobe'); } catch (e) { host.replaceChildren(stateBox('error', e.message, load)); return; }
    preview = null; render();
  }
  async function act(body, label) {
    const status = host.querySelector('.ioWStatus');
    try { status.textContent = label + '…'; await call('/wardrobe', body); await load(); window.dispatchEvent(new CustomEvent('io:appearance-changed')); onChanged?.(); host.querySelector('.ioWStatus').textContent = label + ' — done.'; }
    catch (e) { status.textContent = e.message; }
  }
  function cmp(item) {
    const slot = item.slot, cur = data.owned.find(o => o.worn && o.slot === slot);
    if (!cur || cur.id === item.id) return null;
    const d = (a, b, inv) => { const x = Math.round((a - b) * 10) / 10; return x === 0 ? h('b', {text: '±0'}) : h('b', {class: (x > 0) !== !!inv ? 'up' : 'down', text: (x > 0 ? '+' : '') + x}); };
    return h('p', {class: 'ioWCmp'}, 'Compared with your ' + cur.name + ': protection ', d(item.protection, cur.protection), ', weight ', d(item.weight, cur.weight, true));
  }
  function render() {
    const a = data.appearance;
    const anims = h('div', {class: 'ioWAnims'}, ['idle', 'walk', 'run', 'talk', 'work', 'gesture', 'draw', 'attack', 'block', ...(a.worn.mount ? ['mounted'] : [])].map(n =>
      h('button', {type: 'button', class: n === anim ? 'on' : '', onclick: () => { anim = n; t0 = performance.now(); render(); }, text: n})));
    const stage = h('div', {class: 'ioWStage'}, canvas, anims, DEV_ART ? h('p', {class: 'ioWDev', text: 'Temporary development figures: finished artwork will replace them.'}) : null);
    stage.addEventListener('dragover', e => e.preventDefault());
    stage.addEventListener('drop', e => { e.preventDefault(); const id = e.dataTransfer.getData('text/item'); if (id) act({action: 'wear', item: id}, 'Putting it on'); });
    const slots = h('div', {class: 'ioWSlots'}, data.slots.map(s => {
      const item = data.owned.find(o => o.id === s.item);
      const box = h('div', {class: 'ioWSlot' + (item ? ' filled' : ''), 'data-slot': s.slot}, h('small', {text: s.label}), item ? item.name : h('span', {style: {color: '#7d6f58'}, text: 'empty'}),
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
      const card = h('button', {type: 'button', class: 'ioWItem' + (selected?.id === it.id ? ' sel' : '') + (it.worn ? ' worn' : ''), draggable: !it.market && !it.worn ? 'true' : null},
        h('strong', {text: it.name}), h('small', {text: (data.slots.find(s => s.slot === it.slot)?.label ?? it.slot) + (it.worn ? ' · worn' : '') + (it.hands === 2 ? ' · two hands' : '')}),
        h('span', {class: 'ioChips'}, it.protection ? chip('soldiers', it.protection, 'protection') : null, it.weight ? chip('distance', it.weight, 'weight') : null, it.market ? chip('gold', it.price, 'gold') : chip('day', (it.durability ?? 100) + '%', 'condition', (it.durability ?? 100) < 35 ? 'warn' : undefined)));
      card.onclick = () => { selected = it; preview = it.worn ? null : lookWith(it); render(); };
      card.addEventListener('dragstart', e => e.dataTransfer.setData('text/item', it.id));
      return card;
    }) : [h('p', {class: 'ioNote', text: 'Nothing here yet. The market sells clothing, armour and arms for gold.'})]);
    let detail = null;
    if (selected) {
      const it = selected, row = h('div', {class: 'row'});
      if (it.market) {
        const why = !data.market ? 'You must be at a market, not on the road' : data.gold < it.price ? 'You have ' + data.gold + ' gold' : null;
        row.append(h('button', {type: 'button', class: 'ioBtn primary', disabled: why || null, onclick: () => act({action: 'buy', type: it.type}, 'Buying ' + it.name), text: 'Buy for ' + it.price + ' gold'}));
        if (why) row.append(h('span', {class: 'why', text: why}));
      } else if (it.worn) row.append(h('button', {type: 'button', class: 'ioBtn', onclick: () => act({action: 'remove', slot: it.slot}, 'Taking off ' + it.name), text: 'Take off'}));
      else { row.append(h('button', {type: 'button', class: 'ioBtn primary', disabled: it.why || null, onclick: () => act({action: 'wear', item: it.id}, 'Putting on ' + it.name), text: 'Wear'})); if (it.why) row.append(h('span', {class: 'why', text: it.why})); }
      detail = h('div', {class: 'ioWDetail'}, h('strong', {text: it.name}), h('p', {class: 'ioNote', text: 'Protection ' + it.protection + ' · weight ' + it.weight + (it.hands === 2 ? ' · needs both hands' : '') + (it.heraldic ? ' · bears your arms' : '') + (preview ? ' · shown on your figure as a preview' : '')}), cmp(it), row);
    }
    const side = h('div', {}, h('p', {class: 'ioNote'}, 'Carrying ' + data.weight + ' of ' + data.limit + ' weight · ' + data.gold + ' gold'), slots, tabs, grid, detail, h('p', {class: 'ioWStatus ioNote', 'aria-live': 'polite'}));
    host.replaceChildren(h('div', {class: 'ioWardrobe'}, stage, side));
    if (!raf || !canvas.isConnected) raf = requestAnimationFrame(loop);
  }
  await load();
  return {reload: load};
}
