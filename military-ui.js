// Military actions as contextual choices (v0.40 Phase II, workstream B). One "Begin a siege…" order opens a
// chooser of the four real tactics with their actual daily provisions, pace and casualty rate (layers.js
// SIEGE_TACTICS, the same table the siege uses each day), replacing four separate buttons.
import {sheet, choiceCards, chip, consequence, stateBox} from './ui-kit.js';

export async function chooseSiege({api, done}) {
  const call = api ?? window.api;
  const box = sheet({title: 'Begin a siege', kicker: 'Army orders', body: stateBox('loading', 'Surveying the walls…'), actions: [{label: 'Cancel', close: true}]});
  let o;
  try { o = await call('/siege/options'); } catch (e) { box.setBody(stateBox('error', e.message, () => chooseSiege({api, done}))); return; }
  if (o.active) { box.setBody(consequence({notes: ['Your siege of ' + o.regionName + ' is under way: ' + o.active.tactic + ', progress ' + o.active.progress + ', ' + o.active.casualties + ' fallen so far.']})); return; }
  const cards = choiceCards(o.tactics.map(t => ({id: t.tactic, title: t.label, text: t.text, ok: t.ok, why: t.why,
    chips: [chip('food', t.food + '/day', 'food'), chip('day', t.days, 'days of supply', t.days < 5 ? 'warn' : undefined), chip('soldiers', Math.round(t.loss * 100) + '%', 'daily losses vs garrison', t.loss > .05 ? 'bad' : undefined)]})));
  const any = o.tactics.some(t => t.ok);
  box.setBody([consequence({notes: ['Siege of ' + o.regionName + ' with ' + o.soldiers + ' soldiers and ' + o.food + ' food. A siege is an act of war and is fed every day until it ends.'],
    why: any ? null : o.tactics[0]?.why}), cards.root]);
  box.setActions([{label: 'Cancel', close: true}, {label: 'Begin siege', primary: true, disabled: !any,
    run: async () => { await call('/siege', {tactic: cards.value()}); box.close(); await done?.(); }}]);
}
