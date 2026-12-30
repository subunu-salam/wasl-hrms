// Wasl on the phone. Pages always come from the network, so nobody gets stuck on an old version; without a connection a short page explains it.
// Data (/api) is never stored on the device.
const CACHE = 'wasl-offline-1'; const OFFLINE = '/offline.html';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, '/icons/wasl-192.png'])).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE))); });
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch { /* show a plain notice */ }
  e.waitUntil((async () => { const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }); if (d.tag === 'chat' && open.some((w) => w.focused && w.url.includes('#chat'))) return; await self.registration.showNotification(d.title || 'Wasl', { tag: d.tag, icon: '/icons/wasl-192.png', badge: '/icons/wasl-badge.png', data: { link: /^#[a-z]*$/.test(d.link || '') ? d.link : '#' } }); })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const link = e.notification.data?.link || '#';
  e.waitUntil((async () => { const [w] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }); if (w) { await w.focus(); w.postMessage({ go: link }); } else await self.clients.openWindow(`/${link}`); })());
});
