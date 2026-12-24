// Travelling with another player: asking them from the journey sheet, and answering when they ask you. The rules are the server's (player-party.js).
import {h, sheet, consequence} from './ui-kit.js';

const plural = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
let open = null; // one request on screen at a time
let asking = null; // the sheet that says you have asked someone

// Buttons for the journey sheet: one for each player standing here who could come.
export function askButtons(people, {destination, name, api, box}) {
  return people.slice(0, 4).map(p => ({label: 'Ask ' + p.name + ' to come', run: async () => {
    try { await api('/player-party', {action: 'ask', other: p.id, destination}); }
    catch (e) { box.setBody(consequence({why: e.message})); return; }
    asking = {box, name: p.name};
    box.setBody(consequence({notes: ['You asked ' + p.name + ' to travel with you to ' + name + '. You both set out as soon as they agree. The request lapses at the next dawn.']}));
    box.setActions([{label: 'Take it back', run: async () => { asking = null; await api('/player-party', {action: 'withdraw'}).catch(() => {}); box.close(); }}, {label: 'Close', close: true}]);
  }}));
}

// Called when the server says something changed, and after each page refresh.
let asked = 0, heardLast = 0; // replies can arrive out of order: one older than what is on screen is dropped
export async function checkParty({api, refresh, view = null}) {
  const n = ++asked, v = view ?? await api('/player-party'), i = v.invite; if (n < heardLast) return v; heardLast = n;
  if (asking && !v.asked) { // answered: close it if you are on your way, or say that they are not coming
    const {box, name} = asking; asking = null;
    if (v.with) box.close(); else if (box.root.isConnected) { box.setBody(consequence({notes: [name + ' is not coming this time. You have not set out.']})); box.setActions([{label: 'Close', close: true}]); }
  }
  if (!i) { showBout(v.bout, {api, refresh}); if (!v.bout || v.bout.status === 'over') showMission(v.mission, {api, refresh}); }
  if (!i) { if (open) { open.box.close(); open = null; } if (!view && v.with) { document.dispatchEvent(new CustomEvent('io:set-out')); await refresh?.(); } return v; }
  const key = i.from + '|' + i.to; if (open?.key === key) return v; open?.box.close();
  const answer = async (accept, garrison) => {
    try { await api('/player-party', {action: 'answer', accept, ...(garrison ? {garrison: true} : {})}); }
    catch (e) { box.setBody(consequence({why: e.message})); box.setActions([{label: 'Close', close: true}]); return; }
    open = null; box.close(); if (accept) { document.dispatchEvent(new CustomEvent('io:set-out')); await refresh?.(); }
  };
  const box = sheet({title: 'Travel with ' + i.from + '?', kicker: 'Journey', body: consequence({why: i.why, notes: [i.from + ' asks you to travel together to ' + i.to + '.',
    ...(i.days ? [plural(i.days, 'day') + ' ' + (i.mode === 'mounted' ? 'riding' : 'on foot') + '. You pay your own way: ' + i.food + ' food' + (i.toll ? ' and ' + i.toll + ' gold in tolls' : '') + '.'] : []),
    ...(i.garrison ? ['Your ' + plural(i.soldiers, 'soldier') + ' will stay in camp: you do not have the food to take them.'] : []), 'You both set out at once. Either of you can turn back alone.']}),
    actions: [{label: 'Not now', run: () => answer(false)}, ...(i.why ? [] : [{label: 'Set out together', primary: true, run: () => answer(true, i.garrison)}])], onClose: () => { if (open?.box === box) open = null; }});
  open = {key, box}; return v;
}

// ---- meeting another player in the same settlement: speak, travel, give, spar ----
const notice = text => { document.querySelector('.ioMeetNote')?.remove(); const n = h('div', {class: 'ioMeetNote', role: 'status', text, style: {position: 'fixed', left: '50%', top: '72px', transform: 'translateX(-50%)', zIndex: '100000', maxWidth: 'min(92vw,460px)', padding: '10px 16px', background: '#241c13', color: '#f3e6c8', border: '1px solid #b98a45', borderRadius: '8px'}}); document.body.append(n); setTimeout(() => n.remove(), 9000); };
export function heard(data, ctx) { let note = null; try { note = JSON.parse(data).note; } catch {} if (typeof note === 'string') notice(note); return checkParty(ctx); }
const row = (...kids) => h('div', {style: {display: 'flex', flexWrap: 'wrap', gap: '8px', margin: '8px 0', alignItems: 'center'}}, kids);

export function peopleCard(party, {api, refresh}) {
  if (!party?.people?.length) return null;
  return h('section', {class: 'ioMeetCard'}, h('h4', {text: 'Players here with you'}), party.people.map(p => row(h('strong', {text: p.name}), p.house ? h('span', {class: 'ioNote', text: p.house}) : null,
    h('button', {type: 'button', class: 'ioTownAct', text: 'Meet ' + p.name, onclick: () => meet(p.id, {api, refresh})}))));
}
export async function meet(id, {api, refresh}) {
  let v = await api('/player-party'); const find = () => v.people.find(p => p.id === id), p = find(); if (!p) return notice('They are no longer here.');
  if (v.bout?.other === id && ['invited', 'active'].includes(v.bout.status)) { boutSeen = ''; return showBout(v.bout, {api, refresh}); }
  const out = h('p', {class: 'ioNote', role: 'status'}), body = h('div'), box = sheet({title: p.name, kicker: p.house ?? 'Player', body, actions: [{label: 'Close', close: true}]});
  const button = (label, run) => { const b = h('button', {type: 'button', class: 'ioBtn', text: label}); b.onclick = async () => { if (b.disabled) return; b.disabled = true; try { out.textContent = await run() ?? ''; } catch (e) { out.textContent = e.message; } if (b.isConnected) b.disabled = false; }; return b; };
  const give = async what => { const r = await api('/player-party', {action: 'give', other: id, ...what}); v = await api('/player-party'); paint(); refresh?.(); return 'You gave ' + p.name + ' ' + r.result.gave + '.'; };
  const amount = (kind, have, most) => { const n = h('input', {type: 'number', min: 1, max: Math.min(have, most), value: Math.min(have, 10), 'aria-label': kind + ' to give', style: {width: '6em'}}); return row(n, button('Give ' + kind, () => give({[kind]: Number(n.value)})), h('span', {class: 'ioNote', text: 'You have ' + have})); };
  const paint = () => {
    const purse = v.purse ?? {gold: 0, food: 0, items: []}, now = find(), pick = h('select', {'aria-label': 'Belonging to give'}, purse.items.map(i => h('option', {value: i.id, text: i.name})));
    body.replaceChildren(out, h('h4', {text: 'Speak'}), row(Object.entries(v.phrases ?? {}).map(([key, text]) => button(text, async () => { await api('/player-party', {action: 'say', other: id, phrase: key}); return 'You said: ' + text; }))),
      h('h4', {text: 'Travel together'}), h('p', {class: 'ioNote', text: 'Choose a place on the map and press travel. You can ask ' + p.name + ' to come before you set out.'}),
      h('h4', {text: 'Give'}), h('p', {class: 'ioNote', text: 'Each day you may give one present of gold or a belonging, and food once besides.'}), purse.gold ? amount('gold', purse.gold, 1000) : null, purse.food ? amount('food', purse.food, 100) : null, purse.items.length ? row(pick, button('Give this', () => give({item: pick.value}))) : null,
      h('h4', {text: 'Friendly bout'}), h('p', {class: 'ioNote', text: now?.bout ?? 'Nobody can die and nothing is wagered, but whoever goes down is wounded. They must agree first.'}), now && !now.bout ? row(button('Challenge ' + p.name, async () => { await api('/player-party', {action: 'bout-ask', other: id}); return 'You challenged ' + p.name + '. The bout begins if they agree.'; })) : '');
  };
  paint(); return box;
}

const ORDER = {attack: 'Attack', heavy: 'Heavy blow', block: 'Block', parry: 'Parry', dodge: 'Dodge', recover: 'Catch your breath', surrender: 'Yield'}, STATE = {down: 'down', surrendered: 'yielded'};
const RESULT = {won: 'You won the bout.', lost: 'You lost the bout.', draw: 'Neither of you won.', 'called off': 'The bout was called off. Nobody is hurt.'};
let ring = null, boutSeen = ''; // the bout sheet on screen
export function showBout(b, ctx) {
  if (!b || b.status === 'asked') { if (ring) { const r = ring; ring = null; r.close(); } boutSeen = ''; return; }
  if (b.status === 'over' && !ring) return; // it ended while this page was away: nothing to answer
  const key = JSON.stringify(b); if (key === boutSeen) return; boutSeen = key; // closed by hand: it stays closed until something changes, or until they are met again
  const send = body => async () => { try { await ctx.api('/player-party', body); } catch (e) { notice(e.message); } await checkParty(ctx); };
  const bar = (label, value) => h('label', {style: {display: 'flex', gap: '8px', alignItems: 'center'}}, h('span', {text: label + ' ' + value, style: {minWidth: '7.5em'}}), h('progress', {max: 100, value, style: {flex: '1', minWidth: '0'}}));
  const body = b.status === 'invited' ? consequence({notes: [b.name + ' challenges you to a friendly bout.', 'Nobody can die and nothing is wagered, but whoever goes down is wounded.']}) : h('div', {},
    (b.fighters ?? []).map(f => h('div', {style: {margin: '6px 0'}}, h('strong', {text: (f.you ? 'You' : f.name) + (STATE[f.status] ? ' (' + STATE[f.status] + ')' : '')}), h('span', {class: 'ioNote', text: ' ' + f.weapon}), bar('Health', f.hp), bar('Stamina', f.stamina))),
    b.events.map(e => h('p', {class: 'ioNote', text: e})), h('p', {class: 'ioNote', role: 'status', text: b.status === 'over' ? RESULT[b.result] : b.chosen ? 'You chose: ' + ORDER[b.chosen] + '. Waiting for ' + b.name + '.' : 'Round ' + (b.round + 1) + '. ' + (b.theyChose ? b.name + ' has chosen. ' : '') + 'Choose what you do.'}));
  const actions = b.status === 'invited' ? [{label: 'Decline', run: send({action: 'bout-answer', accept: false})}, {label: 'Accept', primary: true, run: send({action: 'bout-answer', accept: true})}]
    : b.status === 'over' ? [{label: 'Close', close: true}] : [...(b.chosen ? [] : b.actions.map(a => ({label: ORDER[a], run: send({action: 'bout-order', order: a, round: b.round})}))), {label: 'Call it off', run: send({action: 'bout-end'})}];
  if (ring?.root.isConnected) { ring.setBody(body); ring.setActions(actions); } else ring = sheet({title: 'Bout with ' + b.name, kicker: 'Friendly bout', body, actions, onClose: () => { ring = null; }});
}

let work = null; // the mission another player asks you to share
export function showMission(m, ctx) {
  const key = m ? JSON.stringify(m) : ''; if (work?.key === key || !m && !work) return; work?.box?.close(); if (!m) { work = null; return; }
  const n = h('input', {type: 'number', min: 0, max: m.have, value: 0, 'aria-label': 'Soldiers you send', style: {width: '6em'}});
  const answer = accept => async () => { try { await ctx.api('/player-party', {action: 'mission-answer', accept, ...(accept ? {soldiers: Number(n.value)} : {})}); } catch (e) { box.setBody(consequence({why: e.message})); box.setActions([{label: 'Close', close: true}]); return; } box.close(); await ctx.refresh?.(); };
  const box = sheet({title: m.title, kicker: m.from + ' asks for your help', body: h('div', {}, consequence({why: m.why, notes: [m.text, m.from + ' leads' + (m.theirs ? ' with ' + plural(m.theirs, 'soldier') : '') + '. The plan: ' + m.approach + '. It takes ' + plural(m.days, 'day') + ', and neither of you can travel until it ends.', 'You share the gold equally: up to ' + m.gold + ' each. ' + m.from + ' pays the costs.'].filter(Boolean)}),
    m.have && !m.why ? row(h('span', {text: 'Soldiers you send (you have ' + m.have + ')'}), n) : null), actions: [{label: 'Not now', run: answer(false)}, ...(m.why ? [] : [{label: 'Join the mission', primary: true, run: answer(true)}])]});
  work = {key, box};
}
