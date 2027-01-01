// Service worker: app funciona 100% offline e guarda os blocos de mapa já vistos.
const VERSAO = 'inv-v40';
const SHELL = [
  './', './index.html', './app.js', './cub-comum.js', './jornada-comum.js', './equipes-comum.js', './manifest.webmanifest',
  './icon-192.png', './icon-512.png',
  './vendor/leaflet.js', './vendor/leaflet.css', './vendor/xlsx.full.min.js',
  './vendor/images/layers.png', './vendor/images/layers-2x.png',
  './vendor/firebase/firebase-app-compat.js', './vendor/firebase/firebase-auth-compat.js', './vendor/firebase/firebase-firestore-compat.js'
];
const TILES = 'inv-tiles-v1';
const MAX_TILES = 4000;

self.addEventListener('install', e => {
  // cache: 'reload' busca sempre a versão nova no site (sem usar a cópia guardada pelo navegador)
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('inv-') && k !== VERSAO && k !== VERSAO + '-dados' && k !== TILES).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function limitarTiles() {
  const c = await caches.open(TILES);
  const ks = await c.keys();
  for (let i = 0; i < ks.length - MAX_TILES; i++) await c.delete(ks[i]);
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const ehTile = /tile\.openstreetmap\.org|arcgisonline\.com/.test(url.hostname);
  if (ehTile) {
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      try {
        const r = await fetch(e.request);
        if (r.ok || r.type === 'opaque') { c.put(e.request, r.clone()); limitarTiles(); }
        return r;
      } catch (err) { return new Response('', { status: 504 }); }
    }));
    return;
  }
  // cadastro, equipes e códigos: sempre tenta a versão mais nova do repositório; sem internet usa a última baixada
  // página de administração: sempre direto da internet, nunca guardada
  if (url.origin === location.origin && /admin\.html$/i.test(url.pathname)) return;
  if (url.origin === location.origin && /(\.txt|programacao\.json|firebase-config\.js)$/i.test(url.pathname)) {
    const chave = url.origin + url.pathname;
    e.respondWith(fetch(e.request, { cache: 'no-store' }).then(r => {
      if (r.ok) { const copia = r.clone(); caches.open(VERSAO + '-dados').then(c => c.put(chave, copia)); }
      return r;
    }).catch(() => caches.open(VERSAO + '-dados').then(c => c.match(chave)).then(hit => hit || new Response('', { status: 504 }))));
    return;
  }
  if (url.origin === location.origin) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(r => {
      const copia = r.clone();
      caches.open(VERSAO).then(c => c.put(e.request, copia));
      return r;
    }).catch(() => caches.match('./index.html'))));
  }
});

self.addEventListener('message', e => {
  if (e.data && e.data.tipo === 'baixarTiles') {
    const urls = e.data.urls || [];
    caches.open(TILES).then(async c => {
      let n = 0;
      for (const u of urls) {
        try { if (!(await c.match(u))) { const r = await fetch(u, { mode: 'no-cors' }); await c.put(u, r); } } catch (err) {}
        n++;
        if (n % 20 === 0 || n === urls.length) {
          const cls = await self.clients.matchAll();
          cls.forEach(cl => cl.postMessage({ tipo: 'progressoTiles', n, total: urls.length }));
        }
      }
    });
  }
});
