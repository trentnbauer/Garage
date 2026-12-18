// Lets Garage open with no signal. The garage itself is kept by the app (src/lib/offline.ts); this only keeps the app's own files.
// Pages: the network first, the last copy when it can't answer. Built files (/assets/, named by their contents): kept once fetched.
// /api/ is never touched, so nothing private is cached here.
// shortcut: old versions' built files stay in the cache until it's cleared; prune them by the current page's list if it grows too big.
const CACHE = 'garage-app-v2'; // v1 could hold the app's page under a built file's address, which broke importing it

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const r = e.request, url = new URL(r.url);
  if (r.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/p/')) return;
  if (r.mode === 'navigate') { // every app route is the same shell
    e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(cc => cc.put('/', c)); } return res; }).catch(() => caches.match('/').then(m => m || Response.error())));
    return;
  }
  e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => {
    if (res.ok && !/text\/html/.test(res.headers.get('content-type') || '') && (url.pathname.startsWith('/assets/') || /\.(svg|png|webmanifest|woff2?)$/.test(url.pathname))) { const c = res.clone(); caches.open(CACHE).then(cc => cc.put(r, c)); }
    return res;
  })));
});
