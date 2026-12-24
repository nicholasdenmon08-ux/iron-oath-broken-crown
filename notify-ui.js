// Notifications (P1, docs/notifications.md): the "Notifications" settings card, Web Push subscription on this device,
// and the live /events stream with polling as the fallback. mobile.html provides window.ioAuth = {api, pollNotices, ...}.
//  - The browser permission prompt is only ever shown from a button press (a user gesture), never on load.
//  - iOS and iPadOS deliver Web Push only to a web app added to the Home Screen; Safari tabs cannot subscribe.
//  - The session token is never put in a URL: the stream uses a short-lived single-use ticket from POST /events/ticket.
import {h, sheet, consequence} from './ui-kit.js';

const auth = () => window.ioAuth;
const note = text => h('p', {class: 'ioNote', text});
const SEV_LABEL = {critical: 'Critical', important: 'Important', routine: 'Routine'};
const STATUS_LABEL = {queued: 'waiting', sent: 'sent (not proof of receipt)', failed: 'failed', expired: 'expired', suppressed: 'not sent'};

// ---------------- live stream ----------------
const live = window.ioLive ??= {connected: false, failures: 0, source: null, timer: null};
export function startLive() {
  if (live.started) return live; live.started = true;
  if (!('EventSource' in window)) return live; // polling only
  connect();
  navigator.serviceWorker?.addEventListener?.('message', e => { if (e.data?.type === 'io-notification') auth()?.pollNotices?.(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !live.connected) { clearTimeout(live.timer); connect(); } });
  return live;
}
const party = f => { if (auth()) import('./player-party-ui.js?v=3').then(f).catch(() => {}); };
async function connect() {
  clearTimeout(live.timer);
  live.source?.close(); live.source = null; live.connected = false;
  let ticket;
  try { ticket = (await auth().api('/events/ticket', {})).ticket; } catch { return retry(); }
  const es = new EventSource('/events?ticket=' + encodeURIComponent(ticket));
  live.source = es;
  es.addEventListener('hello', () => { live.connected = true; live.failures = 0; auth()?.pollNotices?.(); party(m => m.checkParty(auth())); }); // whatever another player asked while this page was cut off
  es.addEventListener('notice', () => auth()?.pollNotices?.());
  es.addEventListener('clock', e => { try { window.dispatchEvent(new CustomEvent('io:clock', {detail: JSON.parse(e.data)})); } catch {} });
  es.addEventListener('party', e => party(m => m.heard(e.data, auth())));
  es.addEventListener('signedout', () => { es.close(); live.connected = false; });
  es.addEventListener('shutdown', () => { es.close(); live.connected = false; retry(); });
  // The ticket is single-use, so EventSource's own reconnect cannot succeed: close and fetch a fresh ticket.
  es.onerror = () => { es.close(); if (live.source === es) { live.connected = false; retry(); } };
}
// Seconds to wait before trying the live connection again. A restart takes seconds, and until the page is back nobody's invitation can reach it,
// so it tries often for about two minutes; only a server that stays away is asked less and less, down to every five minutes.
export const retryWait = n => [3, 5, 5, 8, 8, 10, 10, 10, 15, 15, 15, 15][n - 1] ?? Math.min(300, 15 * 2 ** (n - 12));
function retry() {
  live.failures++;
  const wait = retryWait(live.failures) * 1000 * (.85 + Math.random() * .3); // not everyone at the same moment
  live.timer = setTimeout(() => { if (document.visibilityState !== 'hidden') connect(); else retry(); }, wait);
}

// ---------------- push on this device ----------------
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
export function pushSupport() {
  if (isIOS() && !standalone()) return {ok: false, why: 'On iPhone and iPad, notifications work only after you add Iron Oath to your Home Screen (Share, then "Add to Home Screen") and open it from there.'};
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return {ok: false, why: 'This browser does not support web notifications. You will still see notices in game.'};
  if (Notification.permission === 'denied') return {ok: false, why: 'Notifications are blocked for this site in your browser settings. Allow them there, then try again.'};
  return {ok: true};
}
const keyBytes = b64 => { const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - b64.length % 4) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); };
async function currentSubscription() { try { const reg = await navigator.serviceWorker.ready; return await reg.pushManager.getSubscription(); } catch { return null; } }
// Must be called from a click handler: the permission prompt needs a user gesture.
export async function enablePush(vapidPublicKey) {
  const s = pushSupport(); if (!s.ok) throw Error(s.why);
  if (!vapidPublicKey) throw Error('Notifications are not available on the server right now.');
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw Error('Permission was not given, so this device will not receive notifications.');
  const reg = await navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready);
  let sub = await reg.pushManager.getSubscription();
  if (sub && sub.options?.applicationServerKey) {
    const cur = new Uint8Array(sub.options.applicationServerKey), want = keyBytes(vapidPublicKey);
    if (cur.length !== want.length || cur.some((b, i) => b !== want[i])) { await sub.unsubscribe(); sub = null; }
  }
  sub ??= await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: keyBytes(vapidPublicKey)});
  const j = sub.toJSON();
  return auth().api('/notify/subscribe', {subscription: {endpoint: j.endpoint, keys: {p256dh: j.keys?.p256dh, auth: j.keys?.auth}}});
}
export async function disablePush() {
  const sub = await currentSubscription();
  if (sub) { const endpoint = sub.endpoint; try { await sub.unsubscribe(); } catch {} return auth().api('/notify/unsubscribe', {id: endpoint}); }
  return auth().api('/notify/prefs', {prefs: {push: false}});
}

// ---------------- the settings card ----------------
let styled = false;
function styles() {
  if (styled) return; styled = true;
  document.head.append(h('style', {text: `.ioNotify table{border-collapse:collapse;width:100%;font-size:.9rem}.ioNotify th,.ioNotify td{padding:4px 6px;border-bottom:1px solid rgba(201,170,113,.15);text-align:left}
.ioNotify td input{width:20px;height:20px;margin:0}.ioNotify .ioNotifyRow{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:6px 0}.ioNotify select,.ioNotify input[type=time]{padding:8px;margin:0}
.ioNotify h4{margin:12px 0 4px;font-family:Georgia,serif;color:#f3e7cc}.ioNotify .ioNotifyHist{font-size:.85rem;margin:4px 0;padding:6px;border-left:3px solid #6d5a33}.ioNotify .ioNotifyHist.critical{border-color:#b34a3a}
.ioNotify .ioNotifyHist small{display:block;color:#bba67c}`}));
}
const fmt = t => t ? new Date(t).toLocaleString([], {dateStyle: 'short', timeStyle: 'short'}) : '';
const timezones = () => { try { return Intl.supportedValuesOf('timeZone'); } catch { return ['UTC']; } };

export async function openNotifications() {
  styles();
  const v = await auth().api('/notify');
  const p = structuredClone(v.prefs);
  const msg = h('div');
  const say = (text, bad) => { msg.replaceChildren(bad ? consequence({why: text}) : note(text)); };
  const body = [msg];

  // Device
  const device = h('div', {class: 'ioAuthSection'}, h('h4', {text: 'This device'}));
  if (v.minor) device.append(note('Your account receives notices in game only. Real-world notifications (push, email and text messages) are not available for it.'));
  else {
    const support = pushSupport(), sub = support.ok ? await currentSubscription() : null;
    device.append(note(sub && p.push ? 'Notifications are on for this device.' : 'Get a notification on this device when something needs you, even when the game is closed.'));
    if (!support.ok) device.append(note(support.why));
    else device.append(h('div', {class: 'ioNotifyRow'},
      h('button', {type: 'button', class: 'ioBtn primary', text: sub && p.push ? 'Re-check this device' : 'Enable notifications', onclick: async e => {
        e.target.disabled = true;
        try { await enablePush(v.vapidPublicKey); say('Notifications are on for this device.'); p.push = true; } catch (err) { say(err.message, true); } finally { e.target.disabled = false; }
      }}),
      sub ? h('button', {type: 'button', class: 'ioBtn', text: 'Turn off on this device', onclick: async e => {
        e.target.disabled = true; try { await disablePush(); say('Notifications are off for this device.'); } catch (err) { say(err.message, true); } finally { e.target.disabled = false; }
      }}) : null));
    if (v.devices.length) device.append(note('Devices receiving notifications: ' + v.devices.length + ' (' + v.devices.map(d => d.service).join(', ') + ').'));
    device.append(note('Lock-screen notifications never show names, places or details, only a short general line. Open the game to read the notice.'));
    device.append(h('div', {class: 'ioNotifyRow'}, h('button', {type: 'button', class: 'ioBtn', text: 'Send a test notification', onclick: async e => {
      e.target.disabled = true; try { await auth().api('/notify/test', {}); say('Test sent. It appears in game at once and on your devices in a moment.'); } catch (err) { say(err.message, true); } finally { e.target.disabled = false; }
    }})));
  }
  device.append(note('Email: ' + (v.channels.email === 'available' ? 'available' : 'not available yet (awaiting approval of a provider)') + '. Text messages: not available yet (awaiting approval).'));
  body.push(device);

  // Categories x severities
  const cats = h('div', {class: 'ioAuthSection'}, h('h4', {text: 'What to notify me about'}),
    note('Everything always appears in game. These choices decide what also reaches your devices.'));
  const table = h('table', null, h('tr', null, h('th', {text: ''}), ...v.severities.map(s => h('th', {text: SEV_LABEL[s]}))));
  for (const [c, label] of Object.entries(v.categories)) {
    if (v.minor && c === 'social') continue;
    table.append(h('tr', null, h('td', {text: label}), ...v.severities.map(s => {
      const box = h('input', {type: 'checkbox', 'aria-label': label + ': ' + SEV_LABEL[s]}); box.checked = !!p.categories[c]?.[s];
      box.onchange = () => { p.categories[c][s] = box.checked; };
      return h('td', null, box);
    })));
  }
  cats.append(table); body.push(cats);

  // Quiet hours
  const tzSel = h('select', {'aria-label': 'Your time zone'});
  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  for (const z of timezones()) tzSel.append(new Option(z, z));
  tzSel.value = !v.prefsSaved || (p.timezone === 'UTC' && !v.prefs.quiet.enabled) ? localTz : p.timezone;
  p.timezone = tzSel.value; tzSel.onchange = () => { p.timezone = tzSel.value; };
  const qOn = h('input', {type: 'checkbox'}); qOn.checked = p.quiet.enabled; qOn.onchange = () => { p.quiet.enabled = qOn.checked; };
  const qStart = h('input', {type: 'time', value: p.quiet.start, 'aria-label': 'Quiet hours start'}); qStart.onchange = () => { p.quiet.start = qStart.value; };
  const qEnd = h('input', {type: 'time', value: p.quiet.end, 'aria-label': 'Quiet hours end'}); qEnd.onchange = () => { p.quiet.end = qEnd.value; };
  const brk = h('input', {type: 'checkbox'}); brk.checked = p.criticalBreaksQuiet; brk.onchange = () => { p.criticalBreaksQuiet = brk.checked; };
  body.push(h('div', {class: 'ioAuthSection'}, h('h4', {text: 'Quiet hours'}),
    h('label', {class: 'ioAuthCheck'}, qOn, ' Hold notifications during quiet hours'),
    h('div', {class: 'ioNotifyRow'}, 'From ', qStart, ' to ', qEnd),
    h('div', {class: 'ioNotifyRow'}, 'Time zone ', tzSel),
    h('label', {class: 'ioAuthCheck'}, brk, ' Let critical events (sieges, captivity, removal proceedings) through during quiet hours'),
    note('Held notifications are sent when quiet hours end, unless they have expired by then. Deadlines in the game run on real time either way.')));

  // Digests
  const mode = s => { const sel = h('select', {'aria-label': SEV_LABEL[s] + ' events'}); sel.append(new Option('one by one', 'immediate'), new Option('in a digest', 'digest')); sel.value = p.modes[s]; sel.onchange = () => { p.modes[s] = sel.value; }; return sel; };
  const freq = h('select', {'aria-label': 'Digest frequency'}); freq.append(new Option('hourly', 'hourly'), new Option('daily', 'daily')); freq.value = p.digest; freq.onchange = () => { p.digest = freq.value; };
  const hour = h('select', {'aria-label': 'Daily digest hour'}); for (let i = 0; i < 24; i++) hour.append(new Option(String(i).padStart(2, '0') + ':00', String(i))); hour.value = String(p.digestHour); hour.onchange = () => { p.digestHour = Number(hour.value); };
  body.push(h('div', {class: 'ioAuthSection'}, h('h4', {text: 'Digests'}),
    h('div', {class: 'ioNotifyRow'}, 'Important events ', mode('important')), h('div', {class: 'ioNotifyRow'}, 'Routine events ', mode('routine')),
    h('div', {class: 'ioNotifyRow'}, 'Send digests ', freq, ' at ', hour), note('Critical events are never held for a digest.')));

  body.push(h('div', {class: 'ioNotifyRow'}, h('button', {type: 'button', class: 'ioBtn primary', text: 'Save preferences', onclick: async e => {
    e.target.disabled = true;
    try { const {push, email, sms, ...rest} = p; await auth().api('/notify/prefs', {prefs: rest}); say('Preferences saved.'); } catch (err) { say(err.message, true); } finally { e.target.disabled = false; }
  }})));

  // Delivery history
  const hist = h('div', {class: 'ioAuthSection'}, h('h4', {text: 'Recent notifications'}),
    note('"Sent" means a push service accepted it; it does not prove your device showed it. Only pressing Acknowledge in game counts as acknowledged.'));
  if (!v.history.length) hist.append(note('None yet.'));
  for (const r of v.history.slice(0, 15)) {
    const ext = r.deliveries.filter(d => d.channel !== 'ingame').map(d => d.channel + ': ' + (STATUS_LABEL[d.status] ?? d.status) + (d.heldForQuietHours && d.status === 'queued' ? ' (quiet hours)' : '') + (d.attempts > 1 ? ', ' + d.attempts + ' tries' : ''));
    hist.append(h('div', {class: 'ioNotifyHist ' + r.severity}, h('strong', {text: r.title}), ' · ' + SEV_LABEL[r.severity] + ' · ' + fmt(r.createdAt),
      h('small', {text: (ext.join('; ') || 'in game only') + ' · ' + (r.acknowledgedAt ? 'acknowledged ' + fmt(r.acknowledgedAt) : r.clickedAt ? 'opened from a notification, not yet acknowledged' : r.seenAt ? 'seen in game, not yet acknowledged' : 'not yet seen') + (r.respondBy ? ' · respond by ' + fmt(r.respondBy) : '')})));
  }
  body.push(hist);
  return sheet({title: 'Notifications', kicker: 'Private', wide: true, body: h('div', {class: 'ioNotify'}, body), actions: [{label: 'Close', close: true}]});
}
