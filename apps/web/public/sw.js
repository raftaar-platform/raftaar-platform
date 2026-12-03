/* global self, caches, fetch, URL, Response */
/* Raftaar rider service worker (T-062, ADR 0006).
 * Scope: /rider only. Keeps the rider screen usable without signal:
 *  - app files (/_next/static, /brand) cache-first; they are content-hashed and public;
 *  - the /rider page network-first, falling back to the last copy this phone saw;
 *  - everything else (server actions, other pages, data) goes straight to the network.
 * Writes made offline are kept in IndexedDB by the page itself, not here. */
const VERSION = "rx-rider-v1";
const PAGES = `${VERSION}-pages`;
const ASSETS = `${VERSION}-assets`;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (!key.startsWith(VERSION)) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  // Sign out or a different person on this phone: forget the cached run sheet.
  if (event.data === "rx-clear") event.waitUntil(caches.delete(PAGES));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/brand/")) {
    event.respondWith(
      caches.open(ASSETS).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  if (req.mode === "navigate" && url.pathname === "/rider") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PAGES);
        try {
          const res = await fetch(req);
          // Only keep a real run sheet, never a login or device-check redirect.
          if (res.ok && !res.redirected) await cache.put("/rider" + url.search, res.clone());
          else if (res.redirected) await caches.delete(PAGES);
          return res;
        } catch {
          return (
            (await cache.match("/rider" + url.search)) ||
            (await cache.match("/rider", { ignoreSearch: true })) ||
            new Response(
              "آپ آف لائن ہیں۔ سگنل آنے پر رائیڈر ایپ دوبارہ کھولیں۔\nYou are offline. Open the rider app again when you have signal.",
              {
                status: 503,
                headers: { "Content-Type": "text/plain; charset=utf-8" },
              },
            )
          );
        }
      })(),
    );
  }
});
