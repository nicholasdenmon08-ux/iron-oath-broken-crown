// Travelling with another player: asking them from the journey sheet, and answering when they ask you. The rules are the server's (player-party.js).
import {sheet, consequence} from './ui-kit.js';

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
export async function checkParty({api, refresh, view = null}) {
  const v = view ?? await api('/player-party'), i = v.invite;
  if (asking && !v.asked) { // answered: close it if you are on your way, or say that they are not coming
    const {box, name} = asking; asking = null;
    if (v.with) box.close(); else if (box.root.isConnected) { box.setBody(consequence({notes: [name + ' is not coming this time. You have not set out.']})); box.setActions([{label: 'Close', close: true}]); }
  }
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
