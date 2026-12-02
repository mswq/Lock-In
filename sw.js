// Service worker: makes the app work offline and installable.
const VERSION = 'lockin-v15';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './press.js',
  './config.js',
  './manifest.webmanifest',
  './icons/stamp-ice-192.png',
  './icons/stamp-ice-512.png',
  './icons/stamp-ice-maskable-512.png',
  './icons/stamp-ice-180.png',
];
// Never change once published, so they're served from the cache without asking the network.
const FIXED = [
  './vendor/three.min.js',
  './foil/day-k0-0.webp',
  './foil/day-k0-1.webp',
  './foil/day-k0-2.webp',
  './foil/day-k1-0.webp',
  './foil/day-k1-1.webp',
  './foil/day-k1-2.webp',
  './foil/day-k2-0.webp',
  './foil/day-k2-1.webp',
  './foil/day-k2-2.webp',
  './foil/day-kb-3.webp',
  './foil/seal-k0.webp',
  './foil/seal-k1.webp',
  './foil/seal-k2.webp',
  './foil/seal-kb.webp',
  './foil/press.webp',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll([...SHELL, ...FIXED].map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Google Fonts: cache after first use so the font works offline too.
  if (url.hostname.endsWith('googleapis.com') || url.hostname.endsWith('gstatic.com') || url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(
      caches.open(VERSION).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        try {
          const res = await fetch(req);
          if (res.ok || res.type === 'opaque') c.put(req, res.clone());
          return res;
        } catch { return hit || Response.error(); }
      })
    );
    return;
  }

  if (url.origin !== location.origin) return;

  if (FIXED.some((u) => new URL(u, self.registration.scope).pathname === url.pathname)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
    return;
  }

  // App shell: network first (so updates show up), fall back to cache offline.
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
  );
});

// Notifications. iPhones require every push to show something.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data?.json() || {}; } catch { /* show the default */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Lock-In', {
    body: d.body || '', tag: d.tag, icon: './icons/stamp-ice-192.png', badge: './icons/stamp-ice-192.png',
    // The tag looks like "post/ID#123": where a tap should go, then the notification's own number.
    data: { open: (String(d.tag || '').match(/^([\w/-]+)#\d+$/) || [])[1] || '' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => {
    const to = e.notification.data?.open;
    const open = all.find((c) => c.url.startsWith(self.registration.scope));
    if (!open) return self.clients.openWindow(to ? './#open=' + to : './');
    if (to) open.postMessage({ open: to });
    return open.focus();
  }));
});
