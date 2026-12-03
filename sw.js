/* Service worker: rede primeiro, cache como reserva.
   Com internet, sempre pega a versão publicada mais nova; sem internet, abre a
   última que viu. Os marcos não passam por aqui — ficam no localStorage. */

const CACHE = 'linear-calendar-v2';

self.addEventListener('install', function () { self.skipWaiting(); });

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (nomes) {
      return Promise.all(nomes.filter(function (n) { return n !== CACHE; })
        .map(function (n) { return caches.delete(n); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  // a sincronização precisa sempre da resposta real do servidor, nunca de cópia
  if (new URL(e.request.url).pathname.indexOf('/api/') === 0) return;
  e.respondWith(
    fetch(e.request).then(function (resp) {
      if (resp.ok && (resp.type === 'basic' || resp.type === 'cors')) {
        const copia = resp.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copia); });
      }
      return resp;
    }).catch(function () {
      return caches.match(e.request, { ignoreSearch: true });
    })
  );
});
