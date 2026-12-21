// Route preview before travel or a march (v0.40 Phase II, workstream A). Asks the server's planner, shows
// duration, provisions, tolls, crossings, passes and known risks, draws the route on the atlas, and only then
// lets the player commit. The server re-plans on commit with the same rules, so the preview cannot drift.
import {sheet, consequence, chip, stateBox} from './ui-kit.js';

const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
export function routeChips(r) {
  if (r.local) return [chip('road', 'A short walk', 'no time or food')];
  const c = r.crossings ?? {};
  return [chip('day', plural(r.days, 'day'), 'on the road'), chip('food', r.food, 'food'), r.toll ? chip('gold', r.toll, 'gold toll') : null,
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

// opts: {to, name, mode: 'foot'|'army', api(path, body?), done()}
export async function confirmTravel({to, name, mode = 'foot', api, done}) {
  const call = api ?? window.api;
  const title = (mode === 'army' ? 'March to ' : 'Travel to ') + name;
  const box = sheet({title, kicker: mode === 'army' ? 'Army orders' : 'Journey', body: stateBox('loading', 'Planning the route…'), onClose: () => showOnAtlas(null), actions: [{label: 'Cancel', close: true}]});
  let p;
  try { p = await call('/travel/preview?to=' + encodeURIComponent(to) + '&mode=' + mode); }
  catch (e) { box.setBody(stateBox('error', e.message, () => confirmTravel({to, name, mode, api, done}))); return; }
  const r = p.route;
  box.setBody(consequence({
    chips: r ? routeChips(r) : [],
    notes: r ? ['From ' + r.from + ' to ' + r.to + (r.heading && !r.local ? ', heading ' + r.heading : '') + (r.kingdoms?.length > 1 ? ', through ' + r.kingdoms.join(' and ') : '') + '.',
      ...(detourNote(r) ? [detourNote(r)] : []),
      r.local ? 'Inside the same settlement: you are there at once, the day does not pass.' : mode === 'army' ? 'Your soldiers march with you; provisions are taken when you set out.' : 'Provisions are taken when you set out; you arrive in ' + plural(r.days, 'day') + ' if nothing delays you.'] : [],
    risks: r?.risks ?? [], why: p.ok ? null : p.why}));
  box.setActions([{label: 'Cancel', close: true}, {label: mode === 'army' ? 'Give the order' : r?.local ? 'Walk there' : 'Set out', primary: true, disabled: !p.ok, why: p.why,
    run: async () => {
      if (mode === 'army') await call('/march', {destination: to}); else await call('/personal-travel', {destination: to});
      box.close(); window.dispatchEvent(new CustomEvent('io:travel-changed')); await done?.();
    }}]);
  if (r) requestAnimationFrame(() => showOnAtlas(r.geometry)); // after the sheet has its final height
}
