// Route preview before travel or a march (v0.40 Phase II, workstream A). Asks the server's planner, shows
// duration, provisions, tolls, crossings, passes and known risks, draws the route on the atlas, and only then
// lets the player commit. The server re-plans on commit with the same rules, so the preview cannot drift.
import {sheet, consequence, chip, stateBox} from './ui-kit.js';

const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
export function routeChips(r) {
  if (r.local) return [chip('road', 'A short walk', 'no time or food')];
  const c = r.crossings ?? {};
  return [r.hours != null && r.hours < 20 ? chip('day', plural(r.hours, 'hour'), 'on the road') : chip('day', plural(r.days, 'day'), 'on the road'), r.mode === 'mounted' ? chip('road', 'Riding', 'mounted') : null, chip('food', r.food, 'food'), r.toll ? chip('gold', r.toll, 'gold toll') : null,
    chip('distance', r.mainRoad, 'mostly'), c.bridge ? chip('bridge', c.bridge, c.bridge === 1 ? 'bridge' : 'bridges') : null,
    c.ford ? chip('ford', c.ford, c.ford === 1 ? 'ford' : 'fords') : null, c.ferry ? chip('ferry', c.ferry, c.ferry === 1 ? 'ferry' : 'ferries') : null,
    r.passes ? chip('pass', r.highestPass + ' m', r.passes === 1 ? 'pass' : 'passes', 'warn') : null].filter(Boolean);
}
// A road much longer than the straight line is a detour: say so, and say which way it goes.
export function detourNote(r) {
  if (!r || r.local || !(r.detour >= 1.6)) return null;
  return 'The road winds: about ' + (Math.round(r.detour * 10) / 10) + ' times the straight-line distance' + (r.waypoints?.length ? ', by way of ' + r.waypoints.join(', ') : '') + ', because no shorter road joins the two.';
}
const showOnAtlas = geometry => window.dispatchEvent(new CustomEvent('io:route-preview', {detail: geometry ?? null}));

// A plain-language length of time on the road: hours for short trips, days otherwise.
export function roadTime(r) {
  if (r.hours != null && r.hours < 20) return 'about ' + plural(r.hours, 'hour') + ' on the road, arriving at the next dawn';
  return plural(r.days, 'day');
}
// opts: {to, name, mode: 'foot'|'mounted'|'army' (personal journeys default to riding when you have a mount), api(path, body?), done()}
export async function confirmTravel({to, name, mode, api, done}) {
  const call = api ?? window.api;
  const title = (mode === 'army' ? 'March to ' : 'Travel to ') + name;
  const box = sheet({title, kicker: mode === 'army' ? 'Army orders' : 'Journey', body: stateBox('loading', 'Planning the route…'), onClose: () => showOnAtlas(null), actions: [{label: 'Cancel', close: true}]});
  let p;
  try { p = await call('/travel/preview?to=' + encodeURIComponent(to) + (mode ? '&mode=' + mode : '')); }
  catch (e) { box.setBody(stateBox('error', e.message, () => confirmTravel({to, name, mode, api, done}))); return; }
  const r = p.route, other = mode === 'army' ? null : (p.choices ?? []).find(c => c.mode !== p.mode && c.ok);
  box.setBody(consequence({
    chips: r ? routeChips(r) : [],
    notes: r ? ['From ' + r.from + ' to ' + r.to + (r.heading && !r.local ? ', heading ' + r.heading : '') + (r.kingdoms?.length > 1 ? ', through ' + r.kingdoms.join(' and ') : '') + '.',
      ...(detourNote(r) ? [detourNote(r)] : []),
      r.local ? 'Inside the same settlement: you are there at once, the day does not pass.' : p.army ? 'Your ' + p.army.soldiers + ' soldiers march with you, on foot, and arrive with you. Provisions for them (' + p.army.rations + ') and for you are taken when you set out.' : mode === 'army' ? 'Your soldiers march with you; provisions are taken when you set out.' : (p.mode === 'mounted' ? 'Riding. ' : 'On foot. ') + 'Provisions are taken when you set out; ' + roadTime(r) + ' if nothing delays you.',
      ...(!r.local && p.company?.going.length ? ['Coming with you: ' + p.company.going.map(x => x.name).join(', ') + '. Their provisions (' + p.company.food + ') come from your stores.'] : []),
      ...(!r.local ? (p.company?.staying ?? []).map(x => x.name + ' stays behind: ' + x.why + '.') : []),
      ...(other ? [(other.mode === 'mounted' ? 'Riding' : 'On foot') + ' it would be ' + (other.hours < 20 ? plural(other.hours, 'hour') : plural(other.days, 'day')) + '.'] : [])] : [],
    risks: r?.risks ?? [], why: p.ok ? null : p.why}));
  box.setActions([{label: 'Cancel', close: true}, ...(other ? [{label: other.mode === 'mounted' ? 'Ride instead' : 'Walk instead', run: () => { box.close(); confirmTravel({to, name, mode: other.mode, api, done}); }}] : []), ...(p.garrison?.ok && p.army ? [{label: 'Leave them garrisoned here', run: async () => { await call('/personal-travel', {destination: to, mode: 'foot', army: 'garrison'}); box.close(); window.dispatchEvent(new CustomEvent('io:travel-changed')); await done?.(); }}] : []), {label: mode === 'army' ? 'Give the order' : p.army ? 'March with your army' : r?.local ? 'Walk there' : 'Set out', primary: true, disabled: !p.ok, why: p.why,
    run: async () => {
      if (mode === 'army') await call('/march', {destination: to}); else await call('/personal-travel', {destination: to, mode: p.mode});
      box.close(); window.dispatchEvent(new CustomEvent('io:travel-changed')); await done?.();
    }}]);
  if (p.ok && r && !r.local && mode !== 'army') { // players standing here can be asked along
    const people = await call('/player-party').then(v => v.people, () => []);
    if (people?.length) { const m = await import('./player-party-ui.js?v=3'); box.addActions?.(m.askButtons(people, {destination: to, name, api: call, box})); }
  }
  if (r) requestAnimationFrame(() => showOnAtlas(r.geometry)); // after the sheet has its final height
}
