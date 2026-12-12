/**
 * ==============================================================================
 * KEYVAULT — SERVICE WORKER (Soporte Offline / PWA)
 * ==============================================================================
 * Un Service Worker es un script que el navegador ejecuta en segundo plano,
 * separado de la página. Actúa como un "proxy" entre la app y la red:
 *   1. INSTALL  -> Descarga y guarda en caché todos los archivos de la app.
 *   2. ACTIVATE -> Borra cachés de versiones antiguas.
 *   3. FETCH    -> Intercepta cada petición y responde desde el caché si existe.
 *
 * IMPORTANTE: Cada vez que modifiques HTML, CSS o JS, incrementa CACHE_VERSION
 * (v1 -> v2) para que los usuarios reciban la nueva versión.
 * ==============================================================================
 */

const CACHE_VERSION = 'v1';
const APP_CACHE = `keyvault-app-${CACHE_VERSION}`;
const FONT_CACHE = `keyvault-fonts-${CACHE_VERSION}`;

// Archivos propios de la app (rutas relativas: funcionan en localhost y en GitHub Pages)
const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './script.js',
  './generator.js',
  './manifest.json',
  './favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

// 1. INSTALL: guardamos el "esqueleto" completo de la aplicación
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()) // Activa esta versión sin esperar a cerrar pestañas
  );
});

// 2. ACTIVATE: eliminamos cachés de versiones anteriores
self.addEventListener('activate', (event) => {
  const validCaches = [APP_CACHE, FONT_CACHE];
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith('keyvault-') && !validCaches.includes(key))
          .map((oldKey) => caches.delete(oldKey))
      ))
      .then(() => self.clients.claim()) // Toma control de las pestañas abiertas
  );
});

// 3. FETCH: estrategia de respuesta según el tipo de recurso
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // A) Fuentes de Google: "Stale-While-Revalidate"
  //    Responde al instante desde caché y actualiza en segundo plano si hay red.
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(request, FONT_CACHE));
    return;
  }

  // B) Archivos propios: "Cache First" con respaldo de red
  if (url.origin === self.location.origin) {
    event.respondWith(cacheFirst(request));
  }
});

async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(APP_CACHE);
      cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    // Sin red y sin caché: si es una navegación, devolvemos la página principal
    if (request.mode === 'navigate') {
      return caches.match('./index.html');
    }
    throw error;
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  const networkFetch = fetch(request)
    .then((response) => {
      if (response.ok || response.type === 'opaque') {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => cached || Response.error()); // Sin red ni caché: el CSS usará la fuente de respaldo

  return cached || networkFetch;
}
