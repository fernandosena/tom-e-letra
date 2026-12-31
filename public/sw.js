// Rede primeiro para o app (sempre atualizado), cache quando a igreja está sem sinal.
const C = 'tom-e-letra-10';
const BASE = ['./', 'estilo.css', 'app.js', 'ouvido.js', 'barras.js', 'painel.js', 'lib/acordes.js', 'lib/vigia.js', 'lib/internet.js', 'lib/harmonia.js', 'lib/cifraclub.js', 'lib/raspagem.js', 'lib/harpa.js', 'lib/hinario.js', 'vendor/young-serif.woff2', 'vendor/figtree.woff2', 'captura.worklet.js', 'lib/tom.js', 'lib/cifra.js', 'lib/letra.js', 'vendor/vosk.js', 'vendor/modelo-pt.bin', 'icone.svg', 'app.webmanifest'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(C).then((c) => c.addAll(BASE))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  if (u.pathname.includes('/vendor/')) { e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request))); return; }
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const k = r.clone(); caches.open(C).then((c) => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request)));
});
