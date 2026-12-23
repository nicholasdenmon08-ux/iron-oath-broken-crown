// A stop on the road (lane #12, exploration.js roadEncounterView). Desktop card; the phone page renders the same
// server list of choices inline. Everything shown comes from the server: the choices, why one is unavailable (the
// conversation-access.js reason) and the local market's quotes. Nothing is sent until the player presses a choice,
// and nothing moves the journey on except "Resume your journey" or "Pass by" (no timers).

// Pure: the card's words and buttons, or null when there is no stop on the road.
export function roadStopModel(enc) {
  if (!enc?.road) return null;
  if (enc.hostile) { // robbers (road-hostile.js); the fight itself is the bout below the choices
    const near = enc.placeName ? ' near ' + enc.placeName : '', o = enc.outcome, many = (enc.band?.length ?? 1) > 1;
    const text = o ? (o.result === 'won' ? 'You drove the robbers off' + near + '.' : o.result === 'lost' ? 'The robbers had the better of it' + near + (o.taken ? ' and took ' + o.taken + ' gold' : '') + '.' : 'Neither side could finish it' + near + '. The robbers slipped away.')
      : enc.gone ? 'The robbers have gone. The road is open.' : enc.band.map(x => x.name).join(', ') + (many ? ' bar' : ' bars') + ' the road' + near + ' and ' + (many ? 'want ' : 'wants ') + enc.demand + ' gold. Nobody can die here, but wounds last until they heal.';
    const open = enc.choices.filter(c => c.available !== false);
    return {title: o ? 'After the fight' : 'Robbers on the road', text, buttons: open.map(c => ({label: c.label + (c.chance ? ' (' + c.chance + '% chance)' : ''), body: {choice: c.choice}})),
      notes: [...enc.choices.filter(c => c.available === false).map(c => c.label + ': ' + c.why), ...open.filter(c => c.risk).map(c => c.risk + '.')]};
  }
  const who = enc.name ? enc.name + (enc.kind ? ', a ' + enc.kind + ',' : '') : null;
  const title = enc.name ? 'Stopped on the road: ' + enc.name : 'Stopped on the road';
  const text = who ? who + ' has stopped you' + (enc.placeName ? ' near ' + enc.placeName : '') + '. Your party waits where it stands; nothing is lost while you talk' + (enc.held ? ' (held ' + enc.held + (enc.held === 1 ? ' day' : ' days') + ' so far)' : '') + '.'
    : 'Whoever stopped you has gone on their way.';
  const buttons = [], notes = [];
  if (enc.name && Number.isFinite(enc.access?.trust)) notes.push('Their trust in you: ' + enc.access.trust + ' of 100.');
  for (const c of enc.choices ?? []) {
    if (c.choice === 'trade') { for (const g of (c.goods ?? []).filter(g => g.buy != null)) buttons.push({label: 'Buy 1 ' + g.good + ' (' + g.buy + ' gold)', body: {choice: 'trade', good: g.good, count: 1, buy: true}});
      for (const g of (c.goods ?? []).filter(g => g.carried > 0)) buttons.push({label: 'Sell 1 ' + g.good + ' (' + g.sell + ' gold)', body: {choice: 'trade', good: g.good, count: 1, buy: false}}); continue; }
    if (c.available === false) { notes.push(c.label + ': ' + (c.why ?? 'not available')); continue; }
    if (c.choice === 'help') { if (c.terms) notes.push(c.terms); for (const o of c.options ?? []) buttons.push({label: 'Give ' + o.gold + ' gold (their trust +' + o.trustGain + ')', body: {choice: 'help', gold: o.gold}}); continue; }
    buttons.push({label: c.label, body: {choice: c.choice}});
  }
  return {title, text, buttons, notes};
}

// DOM: a card element. `send(body)` posts /road-encounter; `act(button, run, opts)` is the shell's ioAct when present.
export function roadStopCard(doc, enc, {send, act} = {}) {
  const m = roadStopModel(enc); if (!m) return null;
  const box = doc.createElement('div'); box.className = 'ioTownEncounter ioRoadStop ioCard'; box.style.scrollMarginTop = '8rem'; /* lands below the sticky top bar and breadcrumb */ box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Stopped on the road');
  const h = doc.createElement('h4'); h.textContent = m.title; box.append(h);
  const p = doc.createElement('p'); p.textContent = m.text; box.append(p);
  for (const n of m.notes) { const q = doc.createElement('p'); q.className = 'ioWhy'; q.textContent = n; box.append(q); }
  const row = doc.createElement('div'); row.className = 'ioRow'; box.append(row);
  for (const b of m.buttons) {
    const btn = doc.createElement('button'); btn.type = 'button'; btn.className = 'ioTownAct'; btn.textContent = b.label; btn.dataset.ioKey = 'road:' + b.body.choice + (b.body.good ? ':' + b.body.good : '') + (b.body.gold ? ':' + b.body.gold : '');
    btn.onclick = () => (act ? act(btn, () => send(b.body), {label: b.label}) : send(b.body));
    row.append(btn);
  }
  return box;
}
