// SuperSuit service worker (issue #350): lets the installed app open without a connection. The app's own files are
// fetched fresh when online and kept for offline (network first); the versioned libraries from the CDN are kept
// once fetched (cache first). The case itself lives in the browser's storage already, and nothing under /api is
// ever cached. No push service is used.
const CACHE = "opencase-app-v1";
const CDN = ["cdnjs.cloudflare.com", "cdn.jsdelivr.net"];
const NEVER = /^\/(api|phone|login|admin|logout|present|demo)\b/;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

const keep = async (request, response) => {
  if (response && response.ok && !response.redirected && (response.type === "basic" || response.type === "cors")) {
    const cache = await caches.open(CACHE);
    await cache.put(request, response.clone());
  }
  return response;
};

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (CDN.includes(url.hostname)) {
    event.respondWith(caches.match(request).then(hit => hit || fetch(request).then(res => keep(request, res))));
    return;
  }
  if (url.origin !== self.location.origin || NEVER.test(url.pathname)) return;
  event.respondWith((async () => {
    try {
      return await keep(request, await fetch(request));
    } catch (err) {
      const hit = await caches.match(request, { ignoreSearch: request.mode === "navigate" });
      if (hit) return hit;
      throw err;
    }
  })());
});

// A notification click brings the app forward
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = all.find(c => new URL(c.url).pathname === "/");
    if (open) return open.focus();
    return self.clients.openWindow(event.notification.data && event.notification.data.url || "/");
  })());
});
