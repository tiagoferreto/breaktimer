// Aumente VERSION a cada publicação: é o que faz os aparelhos baixarem a versão nova.
const VERSION = '2';
const PREFIX = 'breaktimer-';
const CACHE = PREFIX + VERSION;
const FILES = [
  './', 'css/style.css', 'js/app.js', 'js/charts.js', 'js/core.js', 'js/dom.js', 'js/store.js',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  // O domínio github.io é compartilhado com outros projetos: só remove caches deste app.
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
    return hit ?? fetch(e.request);
  }));
});
