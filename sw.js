/* eslint-disable no-restricted-globals */
/**
 * Birdy Offline Service Worker (iOS Safari PWA optimiert)
 * - Sofortiger App-Start (<1s) aus dem lokalen App-Shell-Cache
 * - Automatisches Offline-Caching aller 340 Vogel-Icons in schonenden Paketen
 * - Offline-Kartenkachel-Cache für bereits besuchte Spaziergangsgebiete
 */

const SHELL_CACHE = 'birdy-shell-v1.1.1';
const ICONS_CACHE = 'birdy-icons-v1';
const TILES_CACHE = 'birdy-tiles-v1';
const MAX_CACHED_TILES = 450;

self.window = self;
try {
  importScripts('./data/birds_catalog.js');
} catch (err) {
  self.BIRDY_ICON_FILES = [];
}

const APP_SHELL_FILES = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './data/birds_catalog.js',
  './js/db.js',
  './js/gps.js',
  './js/speech-parser.js',
  './js/map-view.js',
  './js/export-import.js',
  './js/app.js',
  './assets/apple-touch-icon.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/favicon.svg'
];

let isWarmingIcons = false;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      await Promise.all(
        APP_SHELL_FILES.map(async (url) => {
          const resp = await fetch(new Request(url, { cache: 'reload' }));
          if (resp && resp.ok) {
            await cache.put(url, resp);
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const valid = new Set([SHELL_CACHE, ICONS_CACHE, TILES_CACHE]);
      await Promise.all(keys.filter((k) => !valid.has(k)).map((k) => caches.delete(k)));
      await self.clients.claim();
      // Starte Hintergrund-Caching der 340 Vogel-Icons ohne die Aktivierung zu blockieren
      warmBirdIconsCache();
    })()
  );
});

async function broadcastProgress(cached, total, done = false) {
  const clients = await self.clients.matchAll({ type: 'window' });
  for (const client of clients) {
    client.postMessage({
      type: 'ICON_CACHE_PROGRESS',
      cached,
      total,
      done
    });
  }
}

async function warmBirdIconsCache() {
  const files = Array.isArray(self.BIRDY_ICON_FILES) ? self.BIRDY_ICON_FILES : [];
  if (!files.length || isWarmingIcons) return;
  isWarmingIcons = true;

  try {
    const cache = await caches.open(ICONS_CACHE);
    let cachedCount = 0;
    const missingUrls = [];

    for (const file of files) {
      const url = `./bird_icons/${encodeURIComponent(file)}`;
      const hit = await cache.match(url);
      if (hit) {
        cachedCount++;
      } else {
        missingUrls.push(url);
      }
    }

    if (missingUrls.length === 0) {
      await broadcastProgress(files.length, files.length, true);
      isWarmingIcons = false;
      return;
    }

    await broadcastProgress(cachedCount, files.length, false);

    const BATCH_SIZE = 20;
    for (let i = 0; i < missingUrls.length; i += BATCH_SIZE) {
      const batch = missingUrls.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (url) => {
          try {
            const resp = await fetch(url, { cache: 'force-cache' });
            if (resp && resp.ok) {
              await cache.put(url, resp);
              cachedCount++;
            }
          } catch (_) {
            // Einzelne Netzwerkaussetzer ignorieren – wird beim nächsten Öffnen nachgeladen
          }
        })
      );
      await broadcastProgress(cachedCount, files.length, false);
    }

    await broadcastProgress(cachedCount, files.length, cachedCount >= files.length);
  } finally {
    isWarmingIcons = false;
  }
}

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'WARM_ICON_CACHE') {
    warmBirdIconsCache();
  } else if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function trimCache(cacheName, maxItems) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxItems) {
    const deleteCount = keys.length - maxItems;
    for (let i = 0; i < deleteCount; i++) {
      await cache.delete(keys[i]);
    }
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 1. OpenStreetMap Kartenkacheln (Offline-Wiederverwendung im Feld)
  if (url.hostname.endsWith('tile.openstreetmap.org')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(TILES_CACHE);
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const resp = await fetch(req);
          if (resp && resp.ok) {
            cache.put(req, resp.clone()).then(() => trimCache(TILES_CACHE, MAX_CACHED_TILES));
          }
          return resp;
        } catch (err) {
          return new Response('', { status: 504, statusText: 'Offline' });
        }
      })()
    );
    return;
  }

  // Nur Same-Origin-Anfragen ab hier behandeln
  if (url.origin !== self.location.origin) return;

  // 2. Vogel-Icons: Strikte Cache-First-Strategie
  if (url.pathname.includes('/bird_icons/')) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(ICONS_CACHE);
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const resp = await fetch(req);
          if (resp && resp.ok) {
            await cache.put(req, resp.clone());
          }
          return resp;
        } catch (_) {
          const fallback = await cache.match('./bird_icons/Unbekannt.png');
          return fallback || new Response('', { status: 404 });
        }
      })()
    );
    return;
  }

  // 3. Seiten-Navigation (inkl. #import=... Links): Sofort aus App-Shell bedienen
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(SHELL_CACHE);
        const cachedIndex = (await cache.match('./index.html')) || (await cache.match('./'));
        const networkFetch = fetch(req)
          .then((resp) => {
            if (resp && resp.ok) {
              cache.put('./index.html', resp.clone());
            }
            return resp;
          })
          .catch(() => null);

        return cachedIndex || (await networkFetch) || new Response('Offline', { status: 503 });
      })()
    );
    return;
  }

  // 4. App-Shell-Dateien (CSS, JS, Icons, Manifest): Cache-First mit Hintergrund-Aktualisierung
  event.respondWith(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(req, { ignoreSearch: true });
      const fetchPromise = fetch(req)
        .then((resp) => {
          if (resp && resp.ok) {
            cache.put(req, resp.clone());
          }
          return resp;
        })
        .catch(() => null);

      return cached || (await fetchPromise) || new Response('', { status: 504 });
    })()
  );
});
