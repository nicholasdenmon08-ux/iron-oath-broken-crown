// Action outcomes in place (#21 functional UX). Every gameplay mutation shows, where it was pressed:
//   pending  — the control is busy (aria-busy, spinner) and cannot be pressed twice;
//   success  — what the server says happened (its reply or the action journal entry it wrote) and the state it
//              changed, read from a fresh /state after the action (never assumed before the server answers);
//   failure  — the server's reason, with a way to try again and a way to dismiss it.
// The result stays beside the control through the full re-render that follows an action (it is re-attached to
// the same control, or to the card it was in when the control itself is gone), and is remembered per page so it
// is still there when the player comes back. No mechanics here: it only reports what the server did.

const TTL = 5 * 60 * 1000;
const clean = s => String(s ?? '').replace(/\s+/g, ' ').replace(/[\s\u2026.→]+$/u, '').trim();
const words = x => String(x ?? '').replaceAll('_', ' ').replace(/^./, c => c.toUpperCase());
const plural = (n, one, many = one + 's') => n + ' ' + (Math.abs(n) === 1 ? one : many);

// The words the server used, from a reply to an action. Replies are {ok, result} with result a string or an object.
export function serverMessage(response) {
  const x = response?.result;
  const said = [typeof x === 'string' ? x : null, x?.message, x?.story, x?.text, x?.summary, Array.isArray(x?.dialogue) ? x.dialogue.join(' ') : null,
    typeof response?.message === 'string' ? response.message : null, response?.story].find(v => typeof v === 'string' && v.trim());
  return said ? said.trim() : null;
}

const journalHead = s => { const e = s?.actionJournal?.[0]; return e ? (e.id ?? '') + '|' + e.label + '|' + (e.detail ?? '') + '|' + (e.day ?? '') : null; };

// What changed in the player's own state between two /state reads. Pure.
export function stateChanges(before, after) {
  if (!before?.actor || !after?.actor) return [];
  const out = [];
  for (const [k, name] of [['gold', 'Gold'], ['food', 'Provisions'], ['soldiers', 'Soldiers'], ['renown', 'Renown']]) {
    const d = (after.actor[k] ?? 0) - (before.actor[k] ?? 0);
    if (d) out.push({key: k, text: name + ' ' + (d > 0 ? '+' : '') + d + ' (now ' + after.actor[k] + ')', delta: d});
  }
  if (after.day !== before.day && after.day != null) out.push({key: 'day', text: 'Now day ' + after.day});
  if (before.region?.id && after.region?.id && before.region.id !== after.region.id) out.push({key: 'region', text: 'You are now in ' + after.region.name});
  const props = s => (s.properties ?? []).filter(p => p.owner === s.actor.id).length;
  const dp = props(after) - props(before);
  if (dp) out.push({key: 'property', text: dp > 0 ? 'You now hold ' + plural(props(after), 'property', 'properties') : plural(-dp, 'property', 'properties') + ' fewer'});
  const items = s => Object.values(s.actor.inventory ?? {}).reduce((n, v) => n + (typeof v === 'number' ? v : 1), 0);
  const di = items(after) - items(before);
  if (di) out.push({key: 'items', text: (di > 0 ? '+' : '') + plural(di, 'item') + ' in your pack'});
  const march = s => s.army?.march?.destinationName ?? null, journey = s => s.army?.journey?.destinationName ?? null;
  if (march(after) && march(after) !== march(before)) out.push({key: 'march', text: 'Marching to ' + march(after) + ' · arrives on day ' + after.army.march.arrivalDay});
  if (journey(after) && journey(after) !== journey(before)) out.push({key: 'journey', text: 'On the road to ' + journey(after) + ' · arrives on day ' + after.army.journey.arrivalDay});
  else if (journey(after) && after.army.journey.arrivalDay !== before.army?.journey?.arrivalDay) out.push({key: 'journey', text: 'Now arrives at ' + journey(after) + ' on day ' + after.army.journey.arrivalDay + (before.army?.journey?.arrivalDay != null ? ' (was day ' + before.army.journey.arrivalDay + ')' : '')});
  // skills, health, morale and faith the action trained or spent
  const sk = x => x?.actor?.skills ?? {};
  for (const k of new Set([...Object.keys(sk(before)), ...Object.keys(sk(after))])) {
    const d = (sk(after)[k] ?? 0) - (sk(before)[k] ?? 0); if (d && typeof d === 'number') out.push({key: 'skill:' + k, text: words(k) + ' ' + (d > 0 ? '+' : '') + d + ' (now ' + sk(after)[k] + ')'});
  }
  for (const [k, name] of [['health', 'Health'], ['morale', 'Morale'], ['piety', 'Piety'], ['prestige', 'Prestige']]) {
    const x = before.actor[k], y = after.actor[k]; if (typeof x === 'number' && typeof y === 'number' && x !== y) out.push({key: k, text: name + ' ' + (y > x ? '+' : '') + (y - x) + ' (now ' + y + ')'});
  }
  // an item's condition (repairs)
  const cond = x => Object.fromEntries(Object.values(x?.actor?.items ?? {}).filter(i => i && typeof i.durability === 'number').map(i => [i.id, i]));
  for (const [id, it] of Object.entries(cond(after))) { const was = cond(before)[id]; if (was && was.durability !== it.durability) out.push({key: 'item:' + id, text: words(it.name ?? it.type) + ': condition ' + was.durability + ' → ' + it.durability}); }
  // requests now waiting on someone else's answer (mentorship, employment, proposals): accepted, not yet decided
  const bonds = x => Object.fromEntries((x?.society?.mentorship?.bonds ?? []).map(b => [b.id, b]));
  for (const [id, bd] of Object.entries(bonds(after))) if (!bonds(before)[id] && bd.status === 'proposed') {
    const other = bd.role === 'apprentice' ? bd.mentorName : bd.studentName;
    out.push({key: 'request:' + id, text: 'Request sent' + (other ? ' to ' + other : '') + ': ' + (bd.role === 'apprentice' ? 'to teach you ' : 'to learn ') + words(bd.profession) + '. It waits for their answer.'});
  }
  if (!after.army?.camp && before.army?.camp) out.push({key: 'camp', text: 'The army broke camp'});
  if (after.army?.camp && !before.army?.camp) out.push({key: 'camp', text: 'The army made camp at ' + after.army.camp.placeName});
  return out;
}

// The success message for one action: the server's own words first, then the journal entry it recorded, then
// the state it changed. When the server accepted the action and nothing visible changed, it says exactly that.
export function describeOutcome({label, before, after, responses = []}) {
  const title = clean(label) || 'Done';
  const said = responses.map(serverMessage).filter(Boolean);
  const changes = stateChanges(before, after);
  const lines = [...new Set(said)];
  if (!lines.length && after && journalHead(after) && journalHead(after) !== journalHead(before)) {
    const e = after.actionJournal[0];
    const detail = String(e.detail ?? '').trim();
    // journal entries that only record the route (e.g. "/economy") are not words a player should read
    // nor are bare engine words ("army: reroute"): the state changes below say what happened
    const technical = /^[a-z-]+$/.test(e.label ?? '') && /^[a-z-]*$/.test(detail);
    if (!technical && !/^\//.test(e.label ?? '') && !(/\//.test(detail) && !/\s/.test(detail))) lines.push(e.label + (detail ? ': ' + detail : ''));
  }
  const accepted = !lines.length && !changes.length;
  return {tone: 'ok', title, lines: accepted ? ['The server recorded it, but it changed none of your gold, provisions, soldiers, skills, items or holdings, and reported no other result.'] : lines, changes: changes.map(c => c.text), accepted};
}

export function describeFailure({label, message}) {
  const reason = String(message ?? '').trim() || 'The action could not be completed.';
  return {tone: 'error', title: (clean(label) || 'Action') + ' — not done', lines: [reason.charAt(0).toUpperCase() + reason.slice(1)], changes: []};
}

// ---------------------------------------------------------------------------------------------------------------
// Browser part. Pages are <section data-page> elements rebuilt from /state after every action.
const store = new Map(); // page -> {key, heading, card, outcome, at, retry}
const pageOf = el => el?.closest?.('section[data-page]')?.dataset.page ?? null;
const keyOf = b => b?.dataset?.ioKey ?? clean(b?.dataset?.ioRaw ?? b?.textContent ?? b?.getAttribute?.('aria-label'));
function headingOf(el) {
  const sec = el?.closest?.('section[data-page]');
  for (let n = el; n && n !== sec; n = n.previousElementSibling ?? n.parentElement) if (/^H[2-4]$/.test(n.tagName) && n !== el) return clean(n.textContent);
  return null;
}
export function anchorOf(button) {
  if (!button) return null;
  const card = button.closest?.('.ioCard,article,.ioTownPanel');
  return {page: pageOf(button), key: keyOf(button), heading: headingOf(button), card: card ? clean(card.querySelector('h2,h3')?.textContent) : null};
}

export function setPending(button, on) {
  if (!button) return;
  if (on) { button.dataset.ioBusy = '1'; button.disabled = true; button.setAttribute('aria-busy', 'true'); button.classList.add('ioPending'); }
  else { delete button.dataset.ioBusy; button.disabled = false; button.removeAttribute('aria-busy'); button.classList.remove('ioPending'); }
}

function node(doc, outcome, {onRetry, onClose}) {
  const box = doc.createElement('div');
  box.className = 'ioOutcome ' + (outcome.tone === 'error' ? 'err' : 'ok');
  box.setAttribute('role', outcome.tone === 'error' ? 'alert' : 'status');
  box.tabIndex = -1;
  const mark = doc.createElement('span'); mark.className = 'ioOutcomeMark'; mark.setAttribute('aria-hidden', 'true'); mark.textContent = outcome.tone === 'error' ? '!' : '\u2713';
  const body = doc.createElement('div'); body.className = 'ioOutcomeBody';
  const t = doc.createElement('strong'); t.textContent = outcome.title; body.append(t);
  for (const line of outcome.lines) { const p = doc.createElement('p'); p.textContent = line; body.append(p); }
  if (outcome.changes?.length) { const c = doc.createElement('p'); c.className = 'ioOutcomeChanges'; for (const x of outcome.changes) { const s = doc.createElement('span'); s.textContent = x; c.append(s); } body.append(c); }
  const tools = doc.createElement('div'); tools.className = 'ioOutcomeTools';
  if (onRetry) { const r = doc.createElement('button'); r.type = 'button'; r.className = 'ioOutcomeRetry'; r.textContent = 'Try again'; r.onclick = onRetry; tools.append(r); }
  const x = doc.createElement('button'); x.type = 'button'; x.className = 'ioOutcomeX'; x.setAttribute('aria-label', 'Dismiss this result'); x.textContent = '\u00d7'; x.onclick = onClose; tools.append(x);
  box.append(mark, body, tools);
  return box;
}

// Finds where an outcome belongs in the current DOM: the same control, else the card or heading it was under,
// else the top of its page.
function locate(doc, a) {
  const sec = [...doc.querySelectorAll('section[data-page]')].find(s => s.dataset.page === a.page);
  if (!sec) return null;
  const same = [...sec.querySelectorAll('button')].find(b => keyOf(b) === a.key);
  if (same) return {sec, after: same, control: same};
  if (a.card) { const h = [...sec.querySelectorAll('.ioCard h3,article h3,.ioCard h2,article h2,.ioTownPanel h3')].find(x => clean(x.textContent) === a.card); if (h) return {sec, after: h}; }
  if (a.heading) { const h = [...sec.querySelectorAll('h2,h3,h4')].find(x => clean(x.textContent) === a.heading); if (h) return {sec, after: h}; }
  const top = sec.querySelector(':scope > .pageHero') ?? sec.querySelector(':scope > h2');
  return top ? {sec, after: top} : {sec, prepend: true};
}

export function show(doc, a, outcome, {retry = null, focus = true} = {}) {
  if (!a?.page) return null;
  store.set(a.page, {...a, outcome, at: Date.now(), retry});
  return place(doc, a.page, {focus});
}
function place(doc, page, {focus = false} = {}) {
  const rec = store.get(page);
  if (!rec) return null;
  if (Date.now() - rec.at > TTL) { store.delete(page); return null; }
  const where = locate(doc, rec);
  if (!where) return null;
  for (const old of where.sec.querySelectorAll('.ioOutcome')) old.remove();
  const box = node(doc, rec.outcome, {
    onClose: () => { store.delete(page); box.remove(); },
    onRetry: rec.outcome.tone === 'error' && rec.retry ? () => { store.delete(page); box.remove(); const again = locate(doc, rec)?.control; if (again && !again.disabled) again.click(); else rec.retry(); } : null});
  if (where.prepend) where.sec.prepend(box);
  else where.after.after(box);
  if (where.control) where.control.setAttribute('aria-describedby', 'ioOutcome-' + page.replace(/\W+/g, '-'));
  box.id = 'ioOutcome-' + page.replace(/\W+/g, '-');
  if (focus && !where.sec.hidden) {
    const r = box.getBoundingClientRect?.();
    if (r && (r.top < 60 || r.bottom > (doc.defaultView?.innerHeight ?? 1e9))) box.scrollIntoView?.({block: 'nearest'});
  }
  return box;
}
// Called after every full render: puts remembered outcomes back beside their controls.
export function reapply(doc) { for (const page of [...store.keys()]) place(doc, page); }
export function clearAll() { store.clear(); }
export function visible(box) {
  if (!box?.isConnected || box.closest('[hidden]')) return false;
  const r = box.getBoundingClientRect(), h = box.ownerDocument.defaultView.innerHeight;
  return r.height > 0 && r.bottom > 0 && r.top < h;
}

export const STYLES = `.ioOutcome{display:flex;gap:10px;align-items:flex-start;margin:8px 0;padding:10px 12px;border:1px solid #5d6b4a;border-left:4px solid #8fb36a;border-radius:8px;background:#1f2620;color:#eef0e2;font:14px/1.4 system-ui;max-width:640px}
.ioOutcome.err{border-color:#7a3e30;border-left-color:#d0654c;background:#2a1d1b;color:#f6e4dd}
.ioOutcome:focus{outline:2px solid #e6c47a;outline-offset:2px}
.ioOutcomeMark{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-weight:700;background:#8fb36a;color:#14180f}
.ioOutcome.err .ioOutcomeMark{background:#d0654c;color:#1b0f0c}
.ioOutcomeBody{flex:1;min-width:0}.ioOutcomeBody p{margin:3px 0 0}
.ioOutcomeChanges{display:flex;flex-wrap:wrap;gap:6px}.ioOutcomeChanges span{border:1px solid #6b5532;border-radius:999px;padding:1px 8px;font-size:13px;background:#00000030}
.ioOutcomeTools{display:flex;gap:4px;align-items:flex-start}
.ioOutcomeTools button{min-height:32px!important;padding:4px 10px!important;margin:0!important;font-size:13px}
.ioOutcomeX{background:none!important;border:0!important;font-size:18px!important;line-height:1;color:inherit!important}
button.ioPending{position:relative;cursor:progress;opacity:.75}
button.ioPending::after{content:"";display:inline-block;width:.8em;height:.8em;margin-left:.5em;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;vertical-align:-1px;animation:ioOutcomeSpin .8s linear infinite}
@keyframes ioOutcomeSpin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion: reduce){button.ioPending::after{animation:none}}`;
export function ensureStyles(doc) {
  if (doc.getElementById('ioOutcomeCss')) return;
  const st = doc.createElement('style'); st.id = 'ioOutcomeCss'; st.textContent = STYLES; doc.head.append(st);
}

// Inside an open dialog (a sheet that stays open after its action): the result goes at the top of its body.
export function showIn(container, outcome) {
  if (!container) return null;
  for (const old of container.querySelectorAll(':scope > .ioOutcome')) old.remove();
  const box = node(container.ownerDocument, outcome, {onClose: () => box.remove()});
  container.prepend(box);
  return box;
}
// The page the player is looking at (for results of dialogs that closed after acting).
export function currentPage(doc) { return [...doc.querySelectorAll('main > section[data-page]')].find(s => !s.hidden)?.dataset.page ?? null; }
