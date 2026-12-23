// Illustrated inspection panel for the atlas (Phase II): castles, towns, villages, holy places, kingdoms and
// armies. Asks the server what this player may know (/inspect, inspect-view.js) and lays it out with the shared
// interface kit: heraldic crest, resource chips, sections, and contextual actions with themed confirmation.
import {h, chip, stateBox, sheet, consequence} from '/ui-kit.js';

const TYPE = {city: 'City', village: 'Village', fortress: 'Castle', fiefdom: 'Manor', religious: 'Holy place', kingdom: 'Kingdom', tavern: 'Tavern', library: 'Library', market: 'Market', temple: 'Temple'};
const typeName = t => TYPE[t] ?? String(t ?? '').replace(/^./, c => c.toUpperCase());
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

// The same heraldry renderer as shields, surcoats and caparisons (paperdoll.js), so arms look identical everywhere.
let doll = null;
function crest(arms, size = 52) {
  const c = h('canvas', {class: 'ioCrest', width: size * 2, height: Math.round(size * 2.3), 'aria-hidden': 'true'});
  c.style.width = size + 'px'; c.style.height = Math.round(size * 1.15) + 'px';
  (doll ??= import('/paperdoll.js?v=3')).then(m => { const ctx = c.getContext('2d'); ctx.lineWidth = 3; m.drawArms(ctx, arms, 6, 6, c.width - 12, c.height - 12); });
  return c;
}
// The commander drawn by the paper-doll renderer from their real appearance and worn equipment, gently idling.
// Only animates on an interval when a multi-frame sprite sheet is active (avoids wasted redraws on crest/portrait).
const formatHouse = hName => { const s = String(hName ?? '').trim(); return s.toLowerCase() === 'mcray' ? 'McCray' : s; };
function figure(look) {
  const mounted = !!look.worn?.mount, c = h('canvas', {class: 'ioInspectFigure', width: 192, height: mounted ? 300 : 256, 'aria-label': 'How ' + (look.name ?? 'the commander') + ' looks'});
  c.style.width = '96px'; c.style.height = (mounted ? 150 : 128) + 'px';
  (doll ??= import('/paperdoll.js?v=3')).then(m => {
    let t = 0, timer = null;
    const ctx = c.getContext('2d');
    const step = () => {
      if (!c.isConnected && t > 0) return clearInterval(timer);
      ctx.clearRect(0, 0, c.width, c.height);
      const drawn = m.drawFigure(ctx, look, {anim: mounted ? 'mounted' : 'idle', t: (t++ % 8) / 8, x: 96, y: c.height - 24, scale: 2 * (mounted ? .72 : 1)});
      if (timer && drawn?.kind !== 'approved-knight' && drawn?.kind !== 'approved-base-character') { clearInterval(timer); timer = null; }
      return drawn;
    };
    const first = step();
    if (first?.kind === 'approved-knight' || first?.kind === 'approved-base-character') timer = setInterval(step, 160);
  }).catch(() => {});
  return c;
}
const section = (title, ...kids) => { const body = kids.flat().filter(Boolean); return body.length ? h('section', {class: 'ioInspectSec'}, h('h4', {text: title}), ...body) : null; };
const facts = rows => { rows = rows.filter(r => r && r[1] != null && r[1] !== ''); return rows.length ? h('dl', {class: 'ioFacts'}, ...rows.flatMap(([k, v]) => [h('dt', {text: k}), h('dd', {text: String(v)})])) : null; };
const who = p => p ? p.name + (p.self ? ' (you)' : '') + (p.house ? ' \u00b7 ' + formatHouse(p.house) : '') : null;
const note = t => t ? h('p', {class: 'ioInspectNote', text: t}) : null;

// The pure status model (routeStatus, hereLine) lives in atlas-client.js and arrives as `statusOf(v)`.
function statusStrip(v, statusOf) {
  const {route: r, here: n, hereLabel} = statusOf?.(v) ?? {}; if (!r && !n) return null;
  return h('div', {class: 'ioRouteStatus ' + (r?.tone ?? ''), role: 'status', 'data-destination': v.place.id},
    r ? h('p', {class: 'ioRS1'}, h('b', {text: '\u2192 ' + r.destination}), ' ' + r.text) : null,
    n ? h('p', {class: 'ioRS2', text: (hereLabel ?? 'Here now') + ': ' + n}) : null);
}

function placeBody(v) {
  const k = v.kingdom, d = v.defences, c = v.condition, t = v.travel;
  const chips = [c ? chip('gold', c.prosperity, 'prosperity') : null, d ? chip('soldiers', d.garrison, 'garrison') : null,
    d?.label ? chip('pass', d.label, '') : null, v.here ? chip('road', 'You are here', '', 'good') : t?.reachable ? chip('day', plural(t.days, 'day'), 'away') : null];
  return [h('div', {class: 'ioChips'}, ...chips.filter(Boolean)),
    v.place.building ? note('Inside ' + v.place.name + ': ' + v.place.building.name + '.') : null,
    section('Allegiance', facts([['Ruler', who(v.allegiance.ruler)], ['Lord', who(v.allegiance.lord)], ['Sworn to', v.allegiance.lord?.liege ?? v.allegiance.ruler?.liege], ['Your holding', v.allegiance.holdsIt ? 'yes' : null]])),
    section('Region', facts([['Kingdom', k.name], ['Culture', k.culture], ['Climate', k.climate], ['Terrain', v.place.terrain], ['Season', k.season], ['Known for', v.specialisations.join(', ')], ['Character', v.profile?.summary ?? v.profile?.label]])),
    v.religious ? section('Community', facts([['Faith', v.religious.faith], ['Buildings', v.religious.house.join(', ')], ['Offers', v.religious.offers.join('; ')], ['Nearest tavern', v.religious.nearestTavern ? v.religious.nearestTavern.name + ' in ' + v.religious.nearestTavern.town + ' (' + plural(v.religious.nearestTavern.days, 'day') + ' on foot)' : null]])) : null,
    d ? section('Defences', facts([['Fortifications', d.label ? d.label + ' (' + d.fortification + ')' : null], ['Garrison', d.garrison], ['Siege', d.siege ? d.siege.besieger + ' \u00b7 ' + d.siege.tactic + ' \u00b7 ' + d.siege.progress + ' progress' : 'none']])) : null,
    c ? section('Conditions', facts([['Prosperity', c.prosperity], ['Unrest', c.unrest], ['Loyalty', c.loyalty], ['Weather', c.weather]])) : null,
    v.establishments.length ? section('Buildings and services', h('ul', {class: 'ioInspectList'}, ...v.establishments.map(e => h('li', {}, h('b', {text: e.name}), ' ' + typeName(e.type))))) : null,
    v.figures.length ? section('Notable people', h('ul', {class: 'ioInspectList'}, ...v.figures.map(f => h('li', {}, h('b', {text: f.name}), ' ' + f.role)))) : null,
    t && !v.here ? section('Getting there', t.reachable ? facts([['On foot', plural(t.days, 'day') + ', ' + t.food + ' food' + (t.toll ? ', ' + t.toll + ' gold toll' : '')], ['Road', t.road?.main], ['Via', t.via], ['Risks', t.road?.risks?.join('; ')]]) : note(t.reason)) : null,
    note(v.notice), v.lastVisit ? note('Last visited ' + (v.lastVisit.daysAgo === 0 ? 'today' : plural(v.lastVisit.daysAgo, 'day') + ' ago') + '.') : null];
}

function armyBody(v) {
  const o = v.orders, s = v.strength;
  const chips = [chip('soldiers', s.soldiers ?? s.label, s.soldiers != null ? 'soldiers' : ''), v.supplies ? chip('food', plural(v.supplies.days, 'day'), 'of food', v.supplies.days < 3 ? 'warn' : null) : null,
    v.morale ? chip('day', v.morale.label, 'morale') : null, o.kind === 'march' && !o.to ? chip('road', 'marching', 'bound for an unknown place') : o.kind === 'march' ? chip('road', o.daysRemaining === 0 ? 'arriving' : plural(o.daysRemaining, 'day'), 'to ' + o.to) : chip('road', o.kind === 'camp' ? 'in camp' : 'holding', o.at)];
  const orders = o.kind === 'march' && !o.to ? 'On the march; where it is bound is not known to you' : o.kind === 'march' ? 'Marching to ' + o.to + ', arriving on day ' + o.arrivalDay + (o.road ? ' (' + o.road.length + ' leagues of road)' : '')
    : o.kind === 'camp' ? 'Encamped at ' + o.at + ' since day ' + o.since + (o.delegatedTo ? ', commanded by ' + o.delegatedTo : '') : 'Holding position in ' + o.at;
  return [h('div', {class: 'ioChips'}, ...chips.filter(Boolean)),
    section('Command', facts([['Commander', who(v.commander)], ['Sworn to', v.commander?.liege], ['Officers', v.officers?.map(x => x.name).join(', ') || (v.own ? 'none appointed' : null)], ['At war with you', v.allegiance.hostile ? 'yes' : null], ['Allied with you', v.allegiance.allied ? 'yes' : null]])),
    section('Orders', h('p', {text: orders})),
    v.strength.composition ? section('Composition', h('ul', {class: 'ioInspectList'}, ...v.strength.composition.map(c => h('li', {}, h('b', {text: String(c.count)}), ' ' + c.type)))) : null,
    v.supplies ? section('Supplies', facts([['Food', v.supplies.food + ' (' + v.supplies.perDay + ' a day on the march)'], ['Treasury', v.supplies.gold + ' gold']])) : null,
    v.commanderLook ? section('The commander', figure(v.commanderLook)) : null,
    v.commanderGear?.length ? section('Commander\u2019s equipment', h('p', {text: v.commanderGear.map(g => g.name).join(', ')})) : null,
    note(v.notice)];
}

// The army's own movement controls, from the same flags as the Military page.
function movementActions(v, run) {
  const m = v.movement; if (!m) return [];
  const a = (label, body, extra = {}) => ({label, run: () => run('/army', body), ...extra});
  return [m.canTurnBack && a('Turn back from the journey', {action: 'turn-back'}),
    m.canCancel && {label: 'Halt and make camp', run: async () => { await run('/army', {action: 'cancel'}); try { await run('/army', {action: 'encamp'}); } catch (e) { window.ioToast?.('The march is halted. The army could not make camp here: ' + e.message, {error: true}); } }},
    m.canEncamp && a('Make camp here', {action: 'encamp'}), m.canExplore && !m.camp && a('Leave the army in camp', {action: 'explore'}),
    m.canRejoin && a('Return to the army', {action: 'rejoin'}), m.canResume && a('Resume the campaign: ' + m.resumeTo.name, {action: 'resume'}, {primary: true})].filter(Boolean);
}

// The settlement's approved illustration, picked exactly as the town header picks it (cinematic-ui.js), shown
// only once /inspect has answered (so only for places this player may see). It starts hidden and is removed when
// there is no art or the image fails, leaving the card exactly as before. The caption names the place and says
// what the picture is, without exposing how it was made.
function placeArt(v) {
  const fig = h('figure', {class: 'ioInspectArt'}); fig.hidden = true;
  import('/cinematic-ui.js?v=4').then(async ui => {
    const pick = ui.atlasPlaceArt(await ui.loadCinematic(), v);
    const img = pick && ui.cinematicImage(pick, {sizes: '(max-width: 899px) 100vw, 460px', alt: 'Illustration of ' + v.place.name, className: 'ioInspectArtImg', eager: true});
    if (!img) return fig.remove();
    img.addEventListener('error', () => fig.remove(), {once: true});
    fig.append(img, h('figcaption', {}, h('b', {text: v.place.name}), h('span', {text: typeName(v.place.type) + (v.kingdom?.name ? ' \u00b7 ' + v.kingdom.name : '')}), h('small', {text: 'Illustration \u00b7 approved art, not a live view'})));
    fig.hidden = false;
  }).catch(() => fig.remove());
  return fig;
}

// Opens the panel. actions: [{label, run, confirm?, primary?}] contextual actions supplied by the atlas.
export async function inspectSheet({kind, id, api, actions = [], fallbackTitle = '', onDone, statusOf = null}) {
  const box = sheet({title: fallbackTitle || 'Looking closer…', kicker: kind === 'army' ? 'Army' : kind === 'convoy' ? 'Trade' : 'Place', body: stateBox('loading', 'Gathering what you know…'), wide: true, actions: [{label: 'Close', close: true}]});
  let v;
  try { v = await api('/inspect?kind=' + kind + '&id=' + encodeURIComponent(id)); }
  catch (e) { box.setBody(stateBox('error', e.message === 'Not visible' ? (kind === 'convoy' ? 'This shipment is out of sight now.' : 'You have no news of this army.') : e.message, () => { box.close(); inspectSheet({kind, id, api, actions, fallbackTitle, statusOf, onDone}); })); return box; }
  if (kind === 'convoy') { // caravans and ships: good, route, progress; owner and cargo only for your own
    const c = v.convoy, head = box.root.querySelector('.ioSheetHead');
    head.querySelector('h3').textContent = (v.own ? 'Your ' : 'A ') + (c.type === 'ship' ? 'merchant ship' : 'caravan'); head.querySelector('small').textContent = c.from.name + ' \u2192 ' + c.to.name;
    const parts = [section('Cargo', facts([['Carrying', c.good], ['Amount', c.quantity], ['Shipper', c.shipper]])),
      section('Route', facts([['From', c.from.name], ['To', c.to.name], ['Progress', Math.round(c.progress * 100) + '%'], ['Arrives', c.eta ? 'in ' + plural(c.eta, 'day') : 'today']]))];
    if (v.notice) parts.push(h('p', {class: 'ioInspectNote', text: v.notice}));
    box.setBody(h('div', {class: 'ioInspect'}, ...parts));
    box.setActions([...actions.map(a => ({label: a.label, run: async () => { await a.run(); box.close(); await onDone?.(a.label); }})), {label: 'Close', close: true}]);
    return box;
  }
  const title = kind === 'army' ? (v.own ? 'Your army' : v.commander?.name ?? fallbackTitle) : (v.place.building?.name ?? v.place.name);
  const kicker = kind === 'army' ? (formatHouse(v.commander?.house) || 'Army') + ' \u00b7 ' + v.location.regionName : typeName(v.place.building?.type ?? v.place.type) + ' \u00b7 ' + v.kingdom.name;
  const arms = kind === 'army' ? v.commander?.arms : (v.allegiance.lord ?? v.allegiance.ruler)?.arms;
  const head = box.root.querySelector('.ioSheetHead');
  head.querySelector('h3').textContent = title; head.querySelector('small').textContent = kicker;
  if (arms) head.prepend(h('div', {class: 'ioSheetCrest'}, crest(arms)));
  const body = kind === 'army' ? armyBody(v) : placeBody(v);
  if (kind === 'place') { body.unshift(placeArt(v)); body.unshift(statusStrip(v, statusOf)); }
  body.unshift(...actions.filter(a => a.note).map(a => h('p', {class: 'ioInspectNote', role: 'status', text: a.note})));
  box.setBody(h('div', {class: 'ioInspect'}, ...body.filter(Boolean)));
  const run = async (path, b) => { const r = await api(path, b); return r; };
  const finish = async label => { box.close(); await onDone?.(label); };
  const all = [...(kind === 'army' && v.own ? movementActions(v, run) : []), ...actions.filter(a => !a.note)];
  const wrap = a => ({label: a.label, primary: a.primary, run: async () => {
    if (a.confirm) { // themed confirmation instead of the browser's confirm()
      box.setBody(h('div', {class: 'ioInspect'}, consequence({notes: [a.confirm]})));
      box.setActions([{label: 'Back', run: () => { box.setBody(h('div', {class: 'ioInspect'}, ...body.filter(Boolean))); box.setActions(list); }}, {label: a.label, primary: true, run: async () => { await a.run(); await finish(a.label); }}]);
      return;
    }
    if (a.keepOpen) return a.run(box);
    await a.run(); await finish(a.label);
  }});
  const list = [...all.map(wrap), {label: 'Close', close: true}];
  box.setActions(list);
  return box;
}

const CSS = `.ioInspect{display:grid;gap:12px}.ioChips{display:flex;flex-wrap:wrap;gap:6px}.ioInspectSec h4{margin:0 0 6px;font:600 .78rem/1.2 inherit;letter-spacing:.08em;text-transform:uppercase;color:#c9aa71}
.ioFacts{display:grid;grid-template-columns:max-content 1fr;gap:4px 14px;margin:0}.ioFacts dt{color:#a8957a}.ioFacts dd{margin:0;color:#f1e6cf}
.ioInspectList{margin:0;padding:0;list-style:none;display:grid;gap:4px}.ioInspectList b{color:#f1e6cf;font-weight:600}.ioInspectNote{margin:0;color:#a8957a;font-size:.92em}
.ioCrest{display:block;filter:drop-shadow(0 2px 3px rgba(0,0,0,.5))}
.ioInspectFigure{display:block;border-radius:8px;background:radial-gradient(ellipse at 50% 42%,rgba(196,154,74,.14),rgba(18,14,11,.85));border:1px solid rgba(157,126,69,.48);padding:4px;box-shadow:inset 0 0 16px rgba(0,0,0,.45)}
.ioInspectArt{position:relative;margin:0;border-radius:8px;overflow:hidden;border:1px solid #8e7954;aspect-ratio:21/9;max-height:150px;background:#3a332b;box-shadow:inset 0 0 0 1px rgba(0,0,0,.4)}
.ioRouteStatus{border-left:3px solid #8e7954;padding:4px 10px;background:rgba(201,170,113,.08);border-radius:0 6px 6px 0;font-size:.92rem;color:#f1e6cf}.ioRouteStatus p{margin:0}.ioRouteStatus.ok{border-color:#d9a441}.ioRouteStatus.good{border-color:#7fae6b}.ioRouteStatus.warn{border-color:#c97a5a}.ioRS2{color:#a8957a;font-size:.85em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ioInspectArtImg{display:block;width:100%;height:100%;object-fit:cover;object-position:50% 60%}
.ioInspectArt figcaption{position:absolute;inset:auto 0 0 0;display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;padding:22px 10px 7px;background:linear-gradient(transparent,rgba(18,15,12,.88));color:#f3e7cc;text-shadow:0 1px 2px #000}
.ioInspectArt figcaption b{font:600 1.02rem/1.2 Georgia,serif}.ioInspectArt figcaption span{color:#e0c78f;font-size:.85em}.ioInspectArt figcaption small{flex-basis:100%;color:#cdbb9a;font-size:.72em;opacity:.85}
/* Lane #51: the card never hides the map it describes. Desktop docks right (the flown-to place stays in view); on a
   phone the bottom sheet is capped lower and its actions share two columns instead of a tall stack. */
@media (min-width:900px){.ioKitSheet:has(.ioInspect){place-items:center end;padding-right:28px}.ioSheetCard:has(.ioInspect) .ioSheetFoot{gap:6px;padding:8px 14px 12px}.ioSheetCard:has(.ioInspect) .ioBtn{min-height:34px;padding:5px 11px;font-size:.88rem}}
@media (max-width:899px){.ioSheetCard:has(.ioInspect){max-height:56vh}.ioSheetCard:has(.ioInspect) .ioSheetHead{padding:10px 14px 6px}.ioSheetCard:has(.ioInspect) .ioSheetBody{padding:8px 14px}.ioSheetCard:has(.ioInspect) .ioSheetFoot{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:8px 12px 10px}.ioSheetCard:has(.ioInspect) .ioBtn{min-height:38px;padding:4px 8px;font-size:.84rem;line-height:1.15}.ioSheetCard:has(.ioInspect) .ioBtn.primary{grid-column:1/-1}}
@media (max-width:899px){.ioInspectArt{aspect-ratio:auto;height:88px}.ioInspectArt figcaption{padding:14px 8px 5px}.ioInspectArt figcaption b{font-size:.95rem}}`;
if (typeof document !== 'undefined' && !document.getElementById('ioInspectCss')) document.head.append(h('style', {id: 'ioInspectCss', text: CSS}));
