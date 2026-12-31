'use strict';

const CACHE = 'zoom-pdv-interface-offline-23';
const INTERFACE = new Set([
  '/app.css', '/app.js', '/idioma-en.js', '/idioma.js', '/microscopio.js', '/reparos.js',
  '/reparos-iphone.js', '/custo-estoque.js', '/resultado-loja.js', '/crediario-loja.js',
  '/capinhas.js', '/peliculas.js', '/peliculas-exportar.js', '/peliculas-ui.js',
  '/ajuda.js', '/gestao-ui.js', '/balcao-ui.js', '/icone.svg', '/manifest.webmanifest',
]);
const raiz = new URL('/', self.location.origin).href;
const principal = new Set(['/', '/index.html']);

async function salvarInterface(resposta) {
  if (!resposta.ok || resposta.redirected || !resposta.headers.get('content-type')?.startsWith('text/html')) return;
  const html = await resposta.clone().text();
  const arquivos = [...new Set(Array.from(html.matchAll(/\b(?:href|src)="([^"]+)"/g), m => {
    const url = new URL(m[1], raiz);
    return url.origin === self.location.origin && INTERFACE.has(url.pathname) ? url.href : null;
  }).filter(Boolean))];
  if (!arquivos.some(f => new URL(f).pathname === '/app.js')) throw new Error('Interface inválida.');
  const cache = await caches.open(CACHE);
  const faltam = (await Promise.all(arquivos.map(async url => (await cache.match(url)) ? null : url))).filter(Boolean);
  await cache.addAll(faltam.map(url => new Request(url, { cache: 'reload' })));
  await cache.put(raiz, resposta);
}
self.addEventListener('install', evento => {
  evento.waitUntil((async () => {
    const r = await fetch(raiz, { cache: 'reload' });
    if (!r.ok) throw new Error('A interface não está disponível.');
    await salvarInterface(r);
    if (!(await caches.match(raiz, { cacheName: CACHE }))) throw new Error('A interface não foi armazenada.');
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', evento => evento.waitUntil(self.clients.claim()));
self.addEventListener('fetch', evento => {
  const req = evento.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate' && principal.has(url.pathname)) {
    evento.respondWith((async () => {
      try {
        const resposta = await fetch(req, { signal: AbortSignal.timeout(5000) });
        if (resposta.status < 500) {
          if (resposta.ok) {
            try { await salvarInterface(resposta.clone()); } catch { /* mantém a última interface completa */ }
          }
          return resposta;
        }
        return await caches.match(raiz, { cacheName: CACHE }) || resposta;
      } catch {
        return await caches.match(raiz, { cacheName: CACHE }) || Response.error();
      }
    })());
  } else if (INTERFACE.has(url.pathname)) {
    evento.respondWith((async () => {
      try {
        const r = await fetch(req, { signal: AbortSignal.timeout(5000) });
        if (r.ok && !r.redirected) {
          try { await (await caches.open(CACHE)).put(req, r.clone()); } catch { /* rede disponível */ }
        }
        if (r.status < 500) return r;
        return await caches.match(req, { cacheName: CACHE }) || r;
      }
      catch { return await caches.match(req, { cacheName: CACHE }) || Response.error(); }
    })());
  }
});
