// Iron Oath interface kit (v0.40 Phase II, workstream B). Small reusable components in plain DOM, so the
// no-build static client gains consistent parts without a framework dependency (decision recorded in
// docs/interface-kit.md): element builder, illustrated icons, resource chips, a dialog that is a centred card
// on desktop and a bottom sheet on phones, consequence previews, and loading / empty / error states.
// Palette: charcoal, parchment, bronze and muted gold.

export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}

// Hand-drawn style line icons (original, 24 px grid, stroke = currentColor).
const PATHS = {
  day: 'M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7',
  food: 'M5 14c0-4 3-7 7-7s7 3 7 7v2H5zM4 16h16v2H4zM9 10.5l.5 1M12 9.5v1.2M15 10.5l-.5 1',
  gold: 'M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8',
  road: 'M8 20l2.5-16M16 20l-2.5-16M12 6v2M12 11v2M12 16v2',
  bridge: 'M3 15h18M3 15c3-5 15-5 18 0M6 15v4M18 15v4M9 12.4V15M15 12.4V15',
  ford: 'M3 9c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0M3 14c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0M8 18h.01M12 18h.01M16 18h.01',
  ferry: 'M4 15h16l-2 4H6zM12 5v10M12 6l5 6h-5M3 21c2-1 4-1 6 0s4 1 6 0 4-1 6 0',
  pass: 'M2 20l7-12 4 6 3-4 6 10zM9 8l1.5 2.5L12 9',
  risk: 'M12 4l9 16H3zM12 10v4M12 17v.01',
  soldiers: 'M8 4v11M5 7h6M16 4v11M13 7h6M6 15h4l-2 5zM14 15h4l-2 5z',
  distance: 'M4 18h16M4 15v6M20 15v6M7 10c0-3 2-5 5-5s5 2 5 5c0 3-5 7-5 7s-5-4-5-7M12 9v.01',
  close: 'M6 6l12 12M18 6L6 18',
};
export function icon(name, size = 18) {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true');
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.6'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  const p = document.createElementNS(ns, 'path'); p.setAttribute('d', PATHS[name] ?? PATHS.risk); s.append(p);
  return s;
}
// A labelled value with an icon, e.g. chip('food', 12, 'food'); tone: 'warn' | 'bad' | undefined.
export function chip(name, value, label, tone) {
  return h('span', {class: 'ioChip' + (tone ? ' ' + tone : ''), title: label}, icon(name, 16), h('b', {text: String(value)}), label ? h('small', {text: label}) : null);
}

export function stateBox(kind, text, retry) {
  const box = h('div', {class: 'ioState ' + kind, role: kind === 'error' ? 'alert' : 'status'},
    kind === 'loading' ? h('span', {class: 'ioSpin', 'aria-hidden': 'true'}) : null, h('span', {text}));
  if (retry) box.append(h('button', {type: 'button', class: 'ioBtn', onclick: retry, text: 'Try again'}));
  return box;
}

// Consequence preview: what an action will cost and risk, before the player commits.
export function consequence({chips = [], notes = [], risks = [], why = null}) {
  return h('div', {class: 'ioConsequence'},
    chips.length ? h('div', {class: 'ioChips'}, chips) : null,
    notes.map(n => h('p', {class: 'ioNote', text: n})),
    risks.length ? h('ul', {class: 'ioRisks'}, risks.map(r => h('li', {}, icon('risk', 15), h('span', {text: r})))) : null,
    why ? h('p', {class: 'ioWhy', role: 'alert'}, icon('risk', 15), h('span', {text: why})) : null);
}

// Selectable cards (one choice), each with a title, a line of description, chips and, when unavailable,
// the reason. Returns {root, value()}.
export function choiceCards(options, {name = 'choice', onPick} = {}) {
  let picked = options.find(o => o.ok !== false)?.id ?? null;
  const root = h('div', {class: 'ioKitChoices', role: 'radiogroup'});
  const paint = () => { for (const c of root.children) { const on = c.dataset.id === picked; c.classList.toggle('on', on); c.setAttribute('aria-checked', String(on)); } };
  for (const o of options) {
    const card = h('button', {type: 'button', class: 'ioKitChoice' + (o.ok === false ? ' off' : ''), role: 'radio', 'data-id': o.id, disabled: o.ok === false || null},
      h('strong', {text: o.title}), o.text ? h('span', {class: 'ioKitChoiceText', text: o.text}) : null,
      o.chips?.length ? h('span', {class: 'ioChips'}, o.chips) : null, o.ok === false && o.why ? h('em', {text: o.why}) : null);
    card.onclick = () => { picked = o.id; paint(); onPick?.(o); };
    root.append(card);
  }
  paint();
  return {root, value: () => picked};
}

// One dialog at a time; Escape, the scrim and Close all dismiss it; Back closes it too on phones.
let openOne = null;
export function sheet({title, kicker, body, actions = [], onClose, crest = null, wide = false}) {
  ensureStyles();
  openOne?.close();
  const panel = h('section', {class: 'ioSheetCard', role: 'dialog', 'aria-modal': 'true', 'aria-label': title});
  const content = h('div', {class: 'ioSheetBody'});
  const foot = h('div', {class: 'ioSheetFoot'});
  const scrim = h('div', {class: 'ioSheetScrim'});
  const root = h('div', {class: 'ioKitSheet'}, scrim, panel);
  const close = () => { if (!root.isConnected) return; root.remove(); document.removeEventListener('keydown', key); if (openOne === api) openOne = null; onClose?.(); };
  const key = e => { if (e.key === 'Escape') close(); };
  if (wide) panel.classList.add('ioSheetWide');
  panel.append(h('div', {class: 'ioSheetHead'}, crest ? h('div', {class: 'ioSheetCrest'}, crest) : null, h('div', {class: 'ioSheetTitle'}, kicker ? h('small', {text: kicker}) : null, h('h3', {text: title})),
    h('button', {type: 'button', class: 'ioSheetX', 'aria-label': 'Close', onclick: close}, icon('close'))), content, foot);
  scrim.addEventListener('click', close);
  document.addEventListener('keydown', key);
  const api = {
    root, close, body: content,
    setBody(node) { content.replaceChildren(...[node].flat().filter(Boolean)); },
    setActions(list) { foot.replaceChildren(); api.addActions(list); },
    addActions(list) {
      foot.append(...list.map(a => {
        const b = h('button', {type: 'button', class: 'ioBtn' + (a.primary ? ' primary' : ''), disabled: a.disabled || null, title: a.why ?? null, text: a.label});
        b.onclick = async () => {
          if (a.close) return close();
          if (b.dataset.ioBusy) return; // no double submission
          b.dataset.ioBusy = '1'; b.disabled = true; b.setAttribute('aria-busy', 'true'); b.classList.add('ioPending');
          // #21: the host page (mobile.html) reports what the server did once the action has run; a sheet that
          // closes leaves its result on the page, a sheet that stays open shows it at the top of its body.
          const track = globalThis.ioTrackStart?.();
          try {
            await a.run?.(api);
            content.querySelectorAll('.ioSheetErr').forEach(x => x.remove());
            await globalThis.ioTrackEnd?.(track, {label: a.label, sheet: api});
          } catch (e) {
            content.querySelectorAll('.ioSheetErr').forEach(x => x.remove()); // one reason at a time, the latest
            const why = consequence({why: e.message}); why.classList.add('ioSheetErr'); content.append(why); why.scrollIntoView?.({block: 'nearest'});
          } finally {
            delete b.dataset.ioBusy; b.disabled = !!a.disabled; b.removeAttribute('aria-busy'); b.classList.remove('ioPending');
          }
        };
        return b;
      }));
    },
  };
  api.setBody(body); api.setActions(actions.length ? actions : [{label: 'Close', close: true}]);
  document.body.append(root); openOne = api;
  panel.querySelector('.ioSheetFoot .primary, .ioSheetX')?.focus();
  return api;
}

let styled = false;
export function ensureStyles() {
  if (styled || typeof document === 'undefined') return; styled = true;
  document.head.append(h('style', {id: 'ioKitStyles', text: `
.ioKitSheet{position:fixed;inset:0;z-index:4000;display:grid;place-items:center}
.ioSheetScrim{position:absolute;inset:0;background:rgba(10,9,8,.55)}
.ioSheetCard{position:relative;width:min(460px,calc(100vw - 32px));max-height:min(78vh,640px);display:flex;flex-direction:column;background:linear-gradient(#2a2622,#211e1b);color:#eadfc8;border:1px solid #8e7954;border-radius:10px;box-shadow:0 18px 50px rgba(0,0,0,.55)}
.ioSheetHead{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;padding:16px 18px 8px;border-bottom:1px solid rgba(201,170,113,.25)}
.ioSheetHead small{color:#c9aa71;letter-spacing:.08em;text-transform:uppercase;font-size:.72rem}
.ioSheetCard h3{margin:2px 0 4px;font-family:Georgia,serif;font-size:1.25rem;color:#f3e7cc}
.ioSheetX{background:none;border:0;color:#c9aa71;padding:6px;min-height:auto;cursor:pointer}
.ioSheetBody{padding:12px 18px;overflow:auto}
.ioSheetWide{width:min(560px,calc(100vw - 32px))}.ioSheetCrest{flex:none}.ioSheetTitle{flex:1;min-width:0}.ioSheetFoot{display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;padding:12px 18px 16px;border-top:1px solid rgba(201,170,113,.18)}
.ioBtn{background:#33302c;color:#eadfc8;border:1px solid #6f6046;border-radius:6px;padding:9px 16px;font:inherit;cursor:pointer;min-height:40px}
.ioBtn.primary{background:linear-gradient(#8a6a37,#6c5128);border-color:#c9aa71;color:#fff6e3;font-weight:600}
.ioBtn:disabled{opacity:.5;cursor:not-allowed}
.ioChips{display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 10px}
.ioChip{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:999px;background:#1a1816;border:1px solid #5d5040;color:#d9c7a3}
.ioChip b{color:#f3e7cc;font-weight:600}.ioChip small{color:#a99677}
.ioChip.warn{border-color:#b48a3c}.ioChip.bad{border-color:#a2463a;color:#f0b6a8}
.ioConsequence .ioNote{margin:6px 0;color:#cdbd9c;font-size:.92rem}
.ioRisks{list-style:none;padding:0;margin:8px 0}.ioRisks li{display:flex;gap:8px;align-items:flex-start;color:#e8c78a;margin:5px 0;font-size:.92rem}
.ioWhy{display:flex;gap:8px;align-items:flex-start;color:#f0b6a8;background:rgba(162,70,58,.15);border:1px solid rgba(162,70,58,.5);padding:8px 10px;border-radius:6px}
.ioState{display:flex;gap:10px;align-items:center;padding:12px;color:#cdbd9c}.ioState.error{color:#f0b6a8}
.ioSpin{width:16px;height:16px;border:2px solid #6f6046;border-top-color:#c9aa71;border-radius:50%;animation:ioSpin 1s linear infinite}
.ioKitChoices{display:grid;gap:8px;margin:6px 0}
.ioKitChoice{display:flex;flex-direction:column;align-items:flex-start;gap:4px;text-align:left;background:#1c1a17;border:1px solid #4f4535;border-radius:8px;padding:10px 12px;color:#e6d8ba;cursor:pointer;font:inherit;min-height:auto}
.ioKitChoice strong{font-family:Georgia,serif;font-size:1.02rem;color:#f3e7cc}.ioKitChoiceText{color:#bfae8c;font-size:.9rem}
.ioKitChoice.on{border-color:#c9aa71;box-shadow:inset 0 0 0 1px #c9aa71;background:#26221d}
.ioKitChoice.off{opacity:.6;cursor:not-allowed}.ioKitChoice em{color:#e7a593;font-style:normal;font-size:.85rem}
.ioKitChoice .ioChips{margin:2px 0 0}.ioKitChoice .ioChip{padding:3px 8px;font-size:.85rem}
@keyframes ioSpin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.ioSpin{animation:none}}
@media (max-width:899px){.ioKitSheet{place-items:end stretch}.ioSheetCard{width:100%;max-height:82vh;border-radius:14px 14px 0 0;padding-bottom:env(safe-area-inset-bottom)}}
`}));
}

// Themed replacements for the browser's confirm() and prompt() (Phase II section 5). Both return promises:
// askConfirm -> true/false; askValue -> the entered string, or null when cancelled (like prompt()).
// askValue offers known names for "… ID" questions so nobody has to type identifiers, and a number field
// where the question asks for an amount.
export function askConfirm(message, {title = 'Are you sure?', confirmLabel = 'Confirm', danger = /war|rebellion|break|renounce|abdicate|transfer|attack|withdraw|confiscate/i.test(message)} = {}) {
  return new Promise(done => {
    let settled = false; const end = v => { if (!settled) { settled = true; done(v); } };
    const box = sheet({title, kicker: danger ? 'This cannot easily be undone' : 'Confirm', body: consequence({notes: [message]}), onClose: () => end(false),
      actions: [{label: 'Cancel', run: () => { end(false); box.close(); }}, {label: confirmLabel, primary: true, run: () => { end(true); box.close(); }}]});
  });
}
const AMOUNT = /gold|price|rent|shares?|soldiers|count|amount|number|how many|days|\(\d+\s*[–-]\s*\d+\)/i;
export function askValue(label, {initial = '', options = [], title = null, choices = null, multi = false} = {}) {
  // #21: a choice among known people, places or holdings is picked from cards, never typed as an internal id
  if (choices?.length) return new Promise(done => {
    let settled = false; const end = v => { if (!settled) { settled = true; done(v); } };
    const picked = new Set(multi ? [] : [choices[0].value]);
    const root = h('div', {class: 'ioKitChoices', role: multi ? 'group' : 'radiogroup', 'aria-label': label});
    const paint = () => { for (const c of root.children) { const on = picked.has(c.dataset.id); c.classList.toggle('on', on); c.setAttribute(multi ? 'aria-pressed' : 'aria-checked', String(on)); } };
    for (const c of choices.slice(0, 60)) root.append(h('button', {type: 'button', class: 'ioKitChoice', role: multi ? null : 'radio', 'data-id': c.value,
      onclick: () => { if (multi) picked.has(c.value) ? picked.delete(c.value) : picked.add(c.value); else { picked.clear(); picked.add(c.value); } paint(); }},
      h('strong', {text: c.label}), c.text ? h('span', {class: 'ioKitChoiceText', text: c.text}) : null));
    paint();
    const box = sheet({title: title ?? label, kicker: 'Your choice', body: [multi ? h('p', {class: 'ioNote', text: 'Choose one or more.'}) : null, root], onClose: () => end(null),
      actions: [{label: 'Cancel', run: () => { end(null); box.close(); }}, {label: 'OK', primary: true, run: () => { if (!picked.size) throw Error('Choose at least one.'); end([...picked].join(',')); box.close(); }}]});
  });
  return new Promise(done => {
    let settled = false; const end = v => { if (!settled) { settled = true; done(v); } };
    const id = 'ioAsk' + Math.random().toString(36).slice(2, 8);
    const numeric = AMOUNT.test(label) && !/\bID\b/.test(label);
    const choices = /\bID\b/.test(label) ? options : [];
    const input = h('input', {id, type: numeric ? 'number' : 'text', inputmode: numeric ? 'numeric' : undefined, value: initial ?? '', autocomplete: 'off', class: 'ioAskInput', list: choices.length ? id + 'L' : undefined, 'aria-label': label});
    const words = /(\w+(?: or \w+)+)$/.exec(label.replace(/[()]/g, ''))?.[1]; // "warning or dismissal" -> buttons
    const pick = words && !numeric ? h('div', {class: 'ioChips'}, ...words.split(' or ').map(w => h('button', {type: 'button', class: 'ioChip', text: w, onclick: () => { input.value = w; }}))) : null;
    const list = choices.length ? h('datalist', {id: id + 'L'}, ...choices.slice(0, 400).map(o => h('option', {value: o.id, label: o.name}))) : null;
    const hint = choices.length ? h('p', {class: 'ioNote', text: 'Start typing a name to choose.'}) : null;
    const submit = () => { end(input.value); box.close(); };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
    const box = sheet({title: title ?? label, kicker: 'Your choice', body: h('div', {class: 'ioAsk'}, h('label', {for: id, text: label}), input, list, pick, hint), onClose: () => end(null),
      actions: [{label: 'Cancel', run: () => { end(null); box.close(); }}, {label: 'OK', primary: true, run: submit}]});
    setTimeout(() => input.focus(), 50);
  });
}
