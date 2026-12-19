// A companion app's service worker (issue #1134), served at /a/<app>/<token>/sw.js: keeps the page and its files so
// the app opens instantly and with no signal. What's saved offline waits in the page's own storage
// (companion-phone.js). The API is never cached. Not imported in modules/index.js.
const SCOPE = self.registration.scope;
const APP = new URL(SCOPE).pathname.split("/")[2] || "";
const CACHE = `companion-${APP}-v1`;
const FILES = [SCOPE, "/companion/companion-phone.js", `/companion/companion-${APP}.js`, "/styles/variables.css", "/styles/phone-upload.css", "/styles/companion-phone.css", "/icons/icon-192.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  // The network first (a turned-off link should say so), the saved copy when there's no signal
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok && (FILES.includes(url.href) || FILES.includes(url.pathname))) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request).then(hit => hit || caches.match(SCOPE))));
});
