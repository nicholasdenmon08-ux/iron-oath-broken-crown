// "A shorter road now exists" (#21, coordinator roll-up #1). This is shown once per journey on the travelling
// card and on the atlas page, only when the server's journey view offers a reroute that saves at least one day
// (travel-view.js journeyView.reroute: available, savesDays, food, text). It reports server data only: nothing
// happens until the player presses Reroute, which posts /army {action:'reroute'}. A dismissal is remembered per
// journey, keyed by the real day of setting out and the destination.

export const dismissKey = jv => 'io-reroute-dismissed:' + (jv?.departedDay ?? '') + ':' + (jv?.to?.id ?? '');

// Pure: the banner's words, or null when there is nothing to offer. `dismissed` is the stored flag.
export function rerouteBanner(jv, dismissed = false) {
  const r = jv?.reroute;
  if (!jv || dismissed || !r?.available || !(r.savesDays >= 1)) return null;
  return {title: 'A shorter road now exists', button: 'Reroute (saves ' + r.savesDays + (r.savesDays === 1 ? ' day' : ' days') + ')', text: r.text ?? null, key: dismissKey(jv)};
}

const store = {get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: k => { try { localStorage.setItem(k, '1'); } catch {} }};

// DOM: render into `parent` (prepended). `run` performs the reroute; `act(button, run, opts)` is the shell's ioAct when
// present (pending, one submission, the result shown in place). Returns the banner element or null.
export function mountRerouteBanner(parent, jv, {run, act} = {}) {
  if (!parent) return null;
  parent.querySelector(':scope > .ioRerouteBanner')?.remove();
  const b = rerouteBanner(jv, store.get(dismissKey(jv)) === '1');
  if (!b) return null;
  const doc = parent.ownerDocument, box = doc.createElement('div');
  box.className = 'ioRerouteBanner ioCard'; box.setAttribute('role', 'status');
  const h = doc.createElement('strong'); h.textContent = b.title; box.append(h);
  if (b.text) { const p = doc.createElement('p'); p.className = 'ioNote'; p.textContent = b.text; box.append(p); }
  const go = doc.createElement('button'); go.type = 'button'; go.textContent = b.button; go.dataset.ioKey = 'journey:reroute';
  go.onclick = () => (act ? act(go, run, {label: 'Reroute'}) : run());
  const x = doc.createElement('button'); x.type = 'button'; x.className = 'ioRerouteDismiss'; x.textContent = 'Not now';
  x.setAttribute('aria-label', 'Dismiss the shorter-road notice for this journey');
  x.onclick = () => { store.set(b.key); box.remove(); };
  const row = doc.createElement('div'); row.className = 'ioRow'; row.append(go, x); box.append(row);
  parent.prepend(box);
  return box;
}
