// A companion app's service worker (issue #1134), served at /a/<app>/<token>/sw.js: keeps the page and its files so
// the app opens instantly and with no signal. What's saved offline waits in the page's own storage
// (companion-phone.js). The API is never cached. Not imported in modules/index.js.
const SCOPE = self.registration.scope;
const APP = new URL(SCOPE).pathname.split("/")[2] || "";
const CACHE = `companion-${APP}-v2`;
const FILES = [SCOPE, "/companion/companion-apps.js", "/companion/companion-phone.js", `/companion/companion-${APP}.js`, "/styles/variables.css", "/styles/phone-upload.css", "/styles/companion-phone.css", "/icons/icon-192.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(self.clients.claim()); });
// The phone's Share button posts here (Share to OpenCase): keep what was shared in this phone's storage, even with no
// signal, and open the app to ask what it is. companion-share.js picks it up from the same database.
const SHARE_DB = `opencase-share-${new URL(SCOPE).pathname.split("/")[3] || ""}`;
function keepShared(rec) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(SHARE_DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore("shared", { keyPath: "id", autoIncrement: true });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => { const tx = open.result.transaction("shared", "readwrite"); tx.objectStore("shared").add(rec); tx.oncomplete = () => { open.result.close(); resolve(); }; tx.onerror = () => reject(tx.error); };
  });
}
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method === "POST" && url.href === `${SCOPE}share`) {
    e.respondWith((async () => {
      try {
        const form = await e.request.formData();
        const files = form.getAll("files").filter(f => f && typeof f === "object" && f.size).map(f => ({ name: f.name || "", type: f.type || "", blob: f }));
        await keepShared({ at: Date.now(), title: String(form.get("title") || ""), text: String(form.get("text") || ""), url: String(form.get("url") || ""), files });
        return Response.redirect(`${SCOPE}?shared=1`, 303);
      } catch { return Response.redirect(`${SCOPE}?shared=0`, 303); }
    })());
    return;
  }
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  // The network first (a turned-off link should say so), the saved copy when there's no signal
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok && (FILES.includes(url.href) || FILES.includes(url.pathname))) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request).then(hit => hit || caches.match(SCOPE))));
});
