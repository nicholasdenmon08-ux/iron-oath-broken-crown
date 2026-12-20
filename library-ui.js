// Inside the Grand Library of Nicholi De'mon (loaded lazily by settlement-client.js when you enter a library).
// Every fact comes from GET /library and /knowledge; every action is POST /library or /knowledge, enforced by the
// server. Nothing here takes free text: works, scholars, fields and answers are chosen from what the server lists.
// Reading a work or the disputes never spends a turn and never moves the clock; commissioning and tutoring use one
// of the day's activity turns, like any other activity.
const CLASS_ORDER = ['documented', 'recollection', 'disputed', 'scholarly'];
const CLASS_NOTE = {
  documented: 'Compiled from the public record or verified at the time.',
  recollection: 'One person\u2019s memory of their own life. Honest, perhaps, but not verified.',
  disputed: 'Partisan accounts, rumours and legends. Read them against each other and the record.',
  scholarly: 'Treatises, primers, compendia and commentaries: works of learning.'
};
let styled = false;
function ensureStyle() {
  if (styled) return; styled = true;
  const st = document.createElement('style');
  st.textContent = '.ioLib details{margin:.4em 0;border:1px solid #4a3c28;border-radius:6px;padding:.3em .6em;background:#221b13}'
    + '.ioLib summary{cursor:pointer;font-weight:600;padding:.2em 0}.ioLib .ioLibClass{margin:.5em 0 .2em;font-size:.95em;color:#e9c98a}'
    + '.ioLib .ioLibWork{display:flex;flex-wrap:wrap;gap:.3em;align-items:center;margin:.2em 0}.ioLib .ioLibWork span{flex:1 1 14em}'
    + '.ioLib .ioLibSide{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.5em}.ioLib .ioLibCol{background:#2a2117;border-radius:6px;padding:.4em}'
    + '.ioLib .ioLibCol h6{margin:.1em 0 .3em;font-size:.9em}.ioLib .ioLibCol p{margin:.2em 0;font-size:.9em}'
    + '.ioLib .ioLibRead{background:#2a2117;border-left:3px solid #c9a45c;padding:.4em .6em;margin:.4em 0}.ioLib .ioLibRead p{margin:.15em 0}'
    + '.ioLib .ioLibWork span.ioLibTag{flex:0 0 auto}.ioLib .ioLibTag{font-size:.8em;padding:0 .4em;border-radius:8px;background:#3b2f1f;color:#e9d7b0;white-space:nowrap}'
    + '@media (max-width:700px){.ioLib .ioLibSide{grid-template-columns:1fr}.ioLib .ioLibWork span{flex-basis:100%}}';
  document.head.append(st);
}
const ENTRY = {death: 'died', marriage: 'married', 'coming-of-age': 'came of age', 'food-shortage': 'food ran short', 'food-recovery': 'the harvests recovered', 'sovereignty-changed': 'sovereignty changed hands', 'institution-threatened': 'an institution of learning was threatened', 'manuscript-authored': 'a work was completed', 'manuscript-lost': 'a work was lost', 'library-acquisition': 'the library acquired a work', recollection: 'the keeper recalls'};
function entryText(e) {
  const who = e.name ? e.name + ' ' : '', rel = e.related?.length ? ' (with ' + e.related.map(r => r.name).join(', ') + ')' : '';
  if (e.type === 'manuscript-authored' && e.title) return 'Day ' + e.day + ': wrote ' + e.title;
  if (e.type === 'recollection') return 'Day ' + e.day + ': ' + e.event + (e.regionName ? ' in ' + e.regionName : '');
  return 'Day ' + e.day + ': ' + who + (ENTRY[e.type] ?? e.type) + rel;
}

// Renders the library panel into `panel`. Returns the library view (or null when the server refuses).
export async function renderLibraryPanel(panel, ctx) {
  ensureStyle();
  const {api, el, actionButton, flash, nav, venue, placeName} = ctx;
  let v = ctx.view; ctx.view = null; // a view fetched moments ago by the scene is used once, then re-read
  try { v ??= await api('/library?place=' + encodeURIComponent(venue.id)); }
  catch (e) { panel.append(el('p', {className: 'ioTownError', textContent: e.message})); return null; }
  const box = el('div', {className: 'ioLib'}); panel.append(box);
  if (!v.grand) {
    box.append(el('p', {className: 'ioNote', textContent: v.note}));
    actionButton(box, 'Research in the stacks (2 gold)', () => api('/venue', {action: 'research'}));
    return v;
  }
  const refresh = async () => { panel.querySelector('.ioLib')?.remove(); await renderLibraryPanel(panel, ctx); };
  const act = (parent, label, run) => actionButton(parent, label, async () => { await run(); await refresh(); });
  box.append(el('p', {className: 'ioNote', textContent: 'Founded by ' + v.founder + '. Kept by ' + (v.keeper.name ?? 'its keeper') + (v.keeper.inResidence ? ', who is in residence.' : ', who is away.') + ' Reading here costs nothing and takes no time; copying and tutoring use an activity turn.'}));
  if (v.readerUntil) box.append(el('p', {className: 'ioTownDone', textContent: 'You hold a reader\u2019s privilege until day ' + v.readerUntil + ': restricted works on these shelves are open to you.'}));

  // The Keeper's Summons
  for (const s of v.summons) {
    const card = el('div', {className: 'ioCard'}, el('h4', {textContent: 'The Keeper\u2019s Summons'}),
      el('p', {textContent: (v.keeper.name ?? 'The Keeper') + ' summoned you on day ' + s.day + (s.title ? ', asking to see your copy of ' + s.title : ' to read among the scholars') + '. It lapses after day ' + s.expires + '.'}));
    if (s.status === 'open') { act(card, 'Accept the summons', () => api('/library', {action: 'answer', summons: s.id, answer: 'accept'})); act(card, 'Decline politely', () => api('/library', {action: 'answer', summons: s.id, answer: 'decline'})); }
    else {
      act(card, 'Present yourself to the Keeper', () => api('/library', {action: 'present', summons: s.id}));
      if (s.reason === 'rare-work') act(card, 'Present yourself and lend your copy to be copied', () => api('/library', {action: 'present', summons: s.id, lend: true}));
    }
    box.append(card);
  }

  const reader = el('div', {className: 'ioLibRead', hidden: true}); reader.setAttribute('aria-live', 'polite');
  const read = async id => {
    reader.hidden = false; reader.replaceChildren(el('p', {className: 'ioNote', textContent: 'Opening the work\u2026'}));
    try {
      const m = await api('/knowledge?view=manuscript&id=' + encodeURIComponent(id));
      const kids = [el('h5', {textContent: m.title}), el('p', {className: 'ioNote', textContent: [m.reliabilityLabel, m.formLabel, m.fieldLabel, m.language + ' tongue', 'written day ' + m.day, m.authors?.length ? 'by ' + m.authors.map(a => a.name).join(', ') : 'anonymous'].filter(Boolean).join(' \u00b7 ')})];
      if (!m.readable) kids.push(el('p', {textContent: 'This work is restricted: only its authors, granted readers and the library\u2019s own may read it.'}));
      if (m.claim) kids.push(el('p', {textContent: 'Concerning ' + m.subject.label + ', the author holds it to have been ' + m.claim + (m.standpoint ? ' (written from ' + m.standpoint + ')' : '') + '.'}));
      if (m.subject && m.facts) { kids.push(el('p', {textContent: 'Concerning ' + m.subject.name + (m.basis ? ' \u2014 ' + m.basis : '') + (m.eventDay != null ? ', day ' + m.eventDay : '') + (m.regionName ? ', ' + m.regionName : '') + '.'})); const f = Object.entries(m.facts); if (f.length) kids.push(el('p', {textContent: f.map(([k, x]) => k + ': ' + x).join('; ')})); if (m.people?.length) kids.push(el('p', {textContent: 'Names: ' + m.people.map(p => p.name).join(', ')})); }
      for (const e of (m.entries ?? []).slice(-25)) kids.push(el('p', {textContent: entryText(e)}));
      if (m.entries && !m.entries.length) kids.push(el('p', {className: 'ioNote', textContent: 'Nothing in it may be shown: what it records concerns people whose lives are private.'}));
      const prov = (m.provenance ?? []).slice(-4).map(p => 'day ' + p.day + ' ' + p.event + (p.holder ? ' (' + p.holder + ')' : '')).join('; ');
      if (prov) kids.push(el('p', {className: 'ioNote', textContent: 'Provenance: ' + prov}));
      kids.push(el('button', {type: 'button', className: 'ioTownAct', textContent: 'Close the book', onclick: () => { reader.hidden = true; }}));
      reader.replaceChildren(...kids);
    } catch (e) { reader.replaceChildren(el('p', {className: 'ioTownError', textContent: e.message})); }
  };
  const section = (room, label, open) => { const d = el('details', {open: !!open}); d.dataset.room = room; d.append(el('summary', {textContent: label})); box.append(d); return d; };
  const workRow = (parent, h, extra) => {
    const m = h.manuscript ?? h, row = el('div', {className: 'ioLibWork'});
    row.append(el('span', {textContent: m.title + ' \u2014 ' + [m.formLabel ?? m.form, m.fieldLabel, h.condition, h.copiesHere > 1 ? h.copiesHere + ' copies here' : null].filter(Boolean).join(', ')}));
    if (m.surviving === 1) row.append(el('span', {className: 'ioLibTag', textContent: 'rare: the only surviving copy'}));
    row.append(el('button', {type: 'button', className: 'ioTownAct', textContent: 'Read', onclick: () => read(m.id)}));
    extra?.(row, h, m); parent.append(row);
  };

  // Reading room
  const rr = section('reading', v.rooms.reading.label + ' \u2014 the catalogue', true);
  let any = false;
  for (const k of CLASS_ORDER) {
    const works = v.rooms.reading.works[k] ?? []; if (!works.length) continue; any = true;
    rr.append(el('h6', {className: 'ioLibClass', textContent: v.reliability[k] + ' (' + works.length + ')'}), el('p', {className: 'ioNote', textContent: CLASS_NOTE[k]}));
    for (const h of works) workRow(rr, h, (row, h) => { if (h.canStudy && v.present) act(row, 'Study it', () => api('/knowledge', {action: 'study', copy: h.id})); });
  }
  if (!any) rr.append(el('p', {className: 'ioNote', textContent: 'The shelves of the reading room are bare: no surviving works are held here yet.'}));
  rr.append(reader);

  // Scriptorium
  const sc = section('scriptorium', v.rooms.scriptorium.label + ' \u2014 copying');
  const scr = v.rooms.scriptorium;
  sc.append(el('p', {className: 'ioNote', textContent: scr.scribes.length ? 'At the desks: ' + scr.scribes.map(s => s.name + (s.busy ? ' (copying)' : '')).join(', ') + '.' : 'No resident scribe is at the desks.'}));
  for (const p of scr.copying) sc.append(el('p', {textContent: (p.title ?? 'A restricted work') + ': ' + Math.floor(p.progress) + ' of ' + p.required + ' days' + (p.mine ? ' \u2014 your commission' : '')}));
  const cost = scr.costs.materials + scr.costs.wage;
  if (v.present && scr.scribes.some(s => !s.busy)) {
    sc.append(el('p', {className: 'ioNote', textContent: 'Commission a copy: ' + scr.costs.materials + ' gold of vellum and ink to the regional treasury and ' + scr.costs.wage + ' gold to the scribe. The copy takes some days.'}));
    const works = CLASS_ORDER.flatMap(k => v.rooms.reading.works[k] ?? []).filter(h => h.manuscript.readable);
    for (const h of works.slice(0, 12)) workRow(sc, h, row => { act(row, 'Copy for me (' + cost + ' gold)', () => api('/library', {action: 'commission', copy: h.id, destination: 'self'})); act(row, 'Copy for the shelves (' + cost + ')', () => api('/library', {action: 'commission', copy: h.id, destination: 'grand-library'})); });
  } else if (v.present) sc.append(el('p', {className: 'ioNote', textContent: 'Every scribe is busy today; commissions wait for a free desk.'}));

  // Archive: records, memoirs and the disputed questions, side by side and never merged
  const ar = section('archive', v.rooms.archive.label + ' \u2014 records, memoirs and disputes');
  const rec = v.rooms.archive.records, side = el('div', {className: 'ioLibSide'});
  for (const k of ['documented', 'recollection', 'disputed']) {
    const col = el('div', {className: 'ioLibCol'}, el('h6', {textContent: v.reliability[k]}));
    if (!rec[k].length) col.append(el('p', {className: 'ioNote', textContent: 'None filed.'}));
    for (const h of rec[k].slice(0, 15)) workRow(col, h);
    side.append(col);
  }
  ar.append(el('p', {className: 'ioNote', textContent: 'Archival records are consulted, not studied: they teach no field, and a rumour is never upgraded because a later record agrees with it.'}), side);
  ar.append(el('h6', {className: 'ioLibClass', textContent: 'Memoirs'}));
  if (!v.rooms.archive.memoirs.length) ar.append(el('p', {className: 'ioNote', textContent: 'No memoir has been deposited yet.'}));
  for (const h of v.rooms.archive.memoirs) workRow(ar, h);
  ar.append(el('h6', {className: 'ioLibClass', textContent: 'Disputed questions'}));
  const disputes = el('div');
  if (!v.rooms.archive.disputes.length) ar.append(el('p', {className: 'ioNote', textContent: 'No question is yet disputed: each subject has a single surviving account.'}));
  for (const d of v.rooms.archive.disputes) ar.append(el('button', {type: 'button', className: 'ioTownAct', textContent: d.label + ' (' + d.works + ' works)', onclick: async () => {
    disputes.replaceChildren(el('p', {className: 'ioNote', textContent: 'Laying the accounts side by side\u2026'}));
    try {
      const x = await api('/library?view=disputes&key=' + encodeURIComponent(d.key)), grid = el('div', {className: 'ioLibSide'});
      for (const k of ['documented', 'recollection', 'disputed']) {
        const col = el('div', {className: 'ioLibCol'}, el('h6', {textContent: v.reliability[k]}));
        if (!x[k].length) col.append(el('p', {className: 'ioNote', textContent: 'Nothing of this kind.'}));
        for (const w of x[k]) col.append(el('p', {textContent: w.title + (w.claim ? ': ' + w.claim : '') + (w.standpoint ? ' (from ' + w.standpoint + ')' : '') + (w.entry ? ': ' + entryText(w.entry) : '') + (w.facts && Object.keys(w.facts).length ? ': ' + Object.entries(w.facts).map(([a, b]) => a + ' ' + b).join(', ') : '')}));
        grid.append(col);
      }
      disputes.replaceChildren(el('h6', {textContent: x.label ?? d.label}), grid);
    } catch (e) { disputes.replaceChildren(el('p', {className: 'ioTownError', textContent: e.message})); }
  }}));
  ar.append(disputes);

  // Scholars' gallery
  const sg = section('scholars', v.rooms.scholars.label + ' \u2014 study under a scholar');
  if (!v.rooms.scholars.scholars.length) sg.append(el('p', {className: 'ioNote', textContent: 'No scholar of the library is in residence.'}));
  for (const s of v.rooms.scholars.scholars) {
    const row = el('div', {className: 'ioLibWork'}, el('span', {textContent: s.name + ' \u2014 ' + s.fields.map(f => f.label + ' ' + f.level).join(', ')}));
    if (v.present) for (const f of s.fields.slice(0, 2)) act(row, 'Study ' + f.label + ' (' + v.rooms.scholars.fee + ' gold)', () => api('/library', {action: 'tutor', scholar: s.id, field: f.field}));
    sg.append(row);
  }
  box.append(nav('Your learning and writing (Guilds)', 'Guilds & contracts'));
  ctx.onView?.(v);
  return v;
}
// Opens one room's section (called when the room is tapped in the scene).
export function openRoom(panel, room) {
  const d = panel.querySelector('.ioLib details[data-room="' + room + '"]'); if (!d) return;
  d.open = true; d.scrollIntoView({block: 'nearest', behavior: 'smooth'});
}
