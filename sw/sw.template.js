/* Tele90 service worker. Generado en el build: no editar dist/sw.js a mano. */
const VERSION = '__VERSION__';
const CACHE = `tele90-shell-${VERSION}`;
const PRECACHE = self.__PRECACHE__;

// Nunca se cachean vídeos, playlists ni segmentos, ni nada de otro origen
// (embeds, páginas de proveedores, enlaces de acceso temporales).
const MEDIA = /\.(m3u8|mpd|ts|m4s|m4a|m4v|mp4|webm|mkv|mov|aac|mp3)(\?|$)/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((p) => new Request(p, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tele90-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (MEDIA.test(url.pathname) || req.headers.has('range')) return;
  if (url.pathname.includes('/demo/')) return;
  // La nube (api/sync.php) siempre va a la red
  if (url.pathname.includes('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          if (res.ok) caches.open(CACHE).then((c) => c.put('./', copy));
          return res;
        })
        .catch(() => caches.match('./', { ignoreSearch: true, ignoreVary: true })),
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(req)),
  );
});
