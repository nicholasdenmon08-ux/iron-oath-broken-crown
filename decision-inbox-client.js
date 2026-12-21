// Decision inbox client (lane #24, phase 1). Read-only: it fetches GET /decisions (the signed-in character's own
// inbox, built on the server) and lists each waiting decision with a button that opens the EXISTING page where it is
// answered with the existing controls. It performs no gameplay action, sends no POST and stores nothing.
// All server text is written with textContent, never as HTML.

const URGENCY_LABEL = {urgent: 'Due now', soon: 'Due soon', normal: 'Waiting', open: 'No deadline'};

// Pure: the text for one row (tested in Node).
export function rowText(item, day) {
  const due = item.dueDay == null ? 'no deadline'
    : item.dueDay <= day ? 'answer by the end of today (day ' + item.dueDay + ')'
    : 'answer by day ' + item.dueDay + ' (' + (item.dueDay - day) + ' day' + (item.dueDay - day === 1 ? '' : 's') + ')';
  return {title: item.title + (item.who?.name ? ' — ' + item.who.name : ''), meta: (URGENCY_LABEL[item.urgency] ?? 'Waiting') + ' · ' + due};
}
export const badgeCount = view => (Number.isSafeInteger(view?.count) && view.count > 0 ? view.count : 0);

const make = (tag, cls, parent, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; parent?.append(e); return e; };

// Render a /decisions view into container. go(page) opens a page; the target is passed along for screens that use it.
export function renderDecisionInbox(container, view, go) {
  container.querySelector('.ioDecisionInbox')?.remove();
  const box = make('div', 'ioDecisionInbox', container);
  make('h3', 'ioHeading', box, 'Decisions awaiting you');
  const items = Array.isArray(view?.items) ? view.items : [];
  if (!items.length) { make('p', 'ioEmpty', box, 'Nothing awaits your answer. Offers, petitions and requests addressed to you will appear here.'); return box; }
  const list = make('ul', 'ioDecisionList', box);
  for (const item of items) {
    const li = make('li', 'ioDecision ioDecision-' + (URGENCY_LABEL[item.urgency] ? item.urgency : 'normal'), list);
    const {title, meta} = rowText(item, view.day);
    const b = make('button', 'ioStep', li, title + ' →'); b.type = 'button';
    b.onclick = () => go(item.link?.page, item.link?.target ?? {});
    make('small', 'ioNote', li, meta);
  }
  make('p', 'ioNote', box, 'Answers are given on each page. Seeing a decision here never counts as answering it.');
  return box;
}

// Set the existing navigation bell's badge (nav-shell's .ioBell) from the server count.
export function applyBadge(bell, count) {
  if (!bell) return;
  bell.querySelector('.ioBadge')?.remove();
  if (count > 0) make('span', 'ioBadge', bell, String(count));
  bell.setAttribute('aria-label', count ? count + ' decisions await you' : 'No pending decisions');
}

// Fetch and render into the existing "Pending decisions" page; update the bell. Returns the view (or null).
export async function mountDecisionInbox({api, main, navigate}) {
  let view;
  try { view = await api('/decisions'); } catch { return null; }
  const page = [...(main?.children ?? [])].find(x => x.dataset?.page === 'Pending decisions');
  if (page) renderDecisionInbox(page, view, p => p && navigate(p));
  applyBadge(document.querySelector('.ioBell'), badgeCount(view));
  return view;
}
