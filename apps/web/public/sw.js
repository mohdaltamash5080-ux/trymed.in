/* TRYMED service worker.
 * Deliberately small: it makes the site installable, shows an offline page when there is no network,
 * caches static build assets, and shows push notifications. It NEVER caches pages, API responses or
 * anything personal (orders, prescriptions, addresses), so stale or private data cannot be served from it. */
const VERSION = 'trymed-v2';
const OFFLINE = '/offline.html';

self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll([OFFLINE, '/icons/icon-192.png'])).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });

self.addEventListener('fetch', (e) => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url); if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/')) return; // never intercept the API
  if (req.mode === 'navigate') { e.respondWith(fetch(req).catch(() => caches.match(OFFLINE))); return; }
  if (url.pathname.startsWith('/_next/static/')) { // immutable, hashed build files
    e.respondWith(caches.open(VERSION).then(async (c) => { const hit = await c.match(req); if (hit) return hit; const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res; }));
  }
});

// Web push: the server sends generic wording only (no medicine names).
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { /* ignore malformed payloads */ }
  e.waitUntil(self.registration.showNotification(d.title || 'TRYMED', { body: d.body || '', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { link: d.link || '/' }, tag: d.tag }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const link = (e.notification.data && e.notification.data.link) || '/';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => { for (const c of cs) { if ('focus' in c) { c.navigate(link); return c.focus(); } } return self.clients.openWindow(link); }));
});
