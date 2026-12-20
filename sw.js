// Iron Oath service worker (io-sw-2). Installable shell only: authenticated data is never cached.
// Push (docs/notifications.md): payloads carry generic text, an in-game link and a click token, never character
// details. A tap opens or focuses the game at that page and reports the click. A click is not an acknowledgment:
// that happens only in game, signed in.
const SW_VERSION = 'io-sw-2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

const sameOriginPath = u => { try { const x = new URL(u || '/', self.location.origin); return x.origin === self.location.origin ? x.pathname + x.hash : '/'; } catch { return '/'; } };

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = {}; }
  const title = typeof d.title === 'string' ? d.title.slice(0, 60) : 'Iron Oath';
  const options = {body: typeof d.body === 'string' ? d.body.slice(0, 160) : 'You have new notices in the realm.', icon: '/icon.svg', badge: '/icon.svg',
    tag: typeof d.tag === 'string' ? d.tag : 'io-notices', renotify: true, requireInteraction: d.requireInteraction === true,
    data: {url: sameOriginPath(d.url), nid: typeof d.nid === 'string' ? d.nid : null, ct: typeof d.ct === 'string' ? d.ct : null, v: SW_VERSION}};
  e.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const {url = '/', nid, ct} = e.notification.data ?? {};
  e.waitUntil((async () => {
    if (nid && ct) { try { await fetch('/notify/click', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({id: nid, t: ct})}); } catch {} }
    const all = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    for (const c of all) {
      if (new URL(c.url).origin !== self.location.origin) continue;
      try { await c.focus(); } catch {}
      try { c.postMessage({type: 'io-notification', url, nid}); } catch {}
      return;
    }
    await self.clients.openWindow(url);
  })());
});
