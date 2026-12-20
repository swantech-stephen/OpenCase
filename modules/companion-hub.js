// The Phone apps home's script (#1162), served at /companion/companion-hub.js for companion-hub.html. It asks OpenCase
// which apps are on this phone (kept for no signal), draws them as big buttons, and registers each app's own offline
// copy so it opens with no signal even before it was first opened. Each app keeps its own queue of what's waiting.
// Not imported in modules/index.js.
(function () {
  const token = location.pathname.replace(/\/+$/, "").split("/").pop();
  const KEY = `companion-hub-${token}`;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; } };
  const write = apps => { try { localStorage.setItem(KEY, JSON.stringify(apps)); localStorage.setItem("companion-hub", location.pathname); } catch { /* private mode */ } };

  // What each app has waiting on this phone (its own storage), so the menu can say so
  const waitingIn = t => new Promise(resolve => {
    try {
      const req = indexedDB.open(`opencase-companion-${t}`, 1);
      req.onupgradeneeded = () => req.result.createObjectStore("outbox", { keyPath: "cid" });
      req.onerror = () => resolve(0);
      req.onsuccess = () => {
        try { const c = req.result.transaction("outbox", "readonly").objectStore("outbox").count(); c.onsuccess = () => { resolve(c.result); req.result.close(); }; c.onerror = () => resolve(0); }
        catch { resolve(0); }
      };
    } catch { resolve(0); }
  });

  async function draw(apps) {
    $("hubEmpty").hidden = !!(apps && apps.length);
    $("hubApps").innerHTML = (apps || []).map(a => {
      const me = CompanionApps.find(a.app);
      return `<a class="hub-app" data-app="${esc(a.app)}" href="${esc(CompanionApps.scope(a.app, a.token))}"><span class="hub-icon" aria-hidden="true">${esc(a.icon)}</span><span class="hub-name">${esc(a.name)}</span>${me ? `<small>${esc(me.blurb.split(/[.:;]/)[0])}</small>` : ""}<em class="hub-waiting" hidden></em></a>`;
    }).join("");
    let total = 0;
    for (const a of apps || []) {
      const n = await waitingIn(a.token);
      total += n;
      const el = $("hubApps").querySelector(`.hub-app[data-app="${a.app}"] .hub-waiting`);
      if (el && n) { el.textContent = `${n} waiting to send`; el.hidden = false; }
    }
    $("hubNet").textContent = !navigator.onLine ? "Offline" : total ? `${total} waiting` : "";
  }
  // Each app's own service worker, so it's kept on the phone for no signal
  async function ready(apps) {
    if (!("serviceWorker" in navigator) || !apps.length) return;
    let n = 0;
    for (const a of apps) {
      const s = CompanionApps.scope(a.app, a.token);
      try { await navigator.serviceWorker.register(`${s}sw.js`, { scope: s }); n++; } catch { /* plain http: no offline copy */ }
    }
    if (n) $("hubReady").textContent = `${n === apps.length ? "All" : n} app${n === 1 ? "" : "s"} kept on this phone for no signal.`;
  }

  const kept = read();
  if (kept) draw(kept);
  fetch(`/api/a/${token}/ping`, { cache: "no-store" })
    .then(r => { if (r.status === 404) { $("hubOff").hidden = false; $("hubApps").innerHTML = ""; $("hubEmpty").hidden = true; try { localStorage.removeItem(KEY); } catch { /* private mode */ } return null; } return r.ok ? r.json() : null; })
    .then(out => { if (!out || !out.config) return; const apps = out.config.apps || []; write(apps); draw(apps); ready(apps); })
    .catch(() => { if (!kept) $("hubEmpty").hidden = false; });

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  // The home keeps nothing waiting, so it moves to OpenCase's https address as soon as this phone trusts it
  async function toHttps() {
    let info = null;
    try { info = await (await fetch("/api/phone-cert/info", { cache: "no-store" })).json(); } catch { info = null; }
    if (!info || !info.httpsPort) return;
    const target = `https://${location.hostname}:${info.httpsPort}`;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000);
    try { if ((await fetch(`${target}/api/phone-cert/ping`, { signal: ctl.signal, cache: "no-store" })).ok) location.replace(`${target}${location.pathname}`); }
    catch { /* not trusted yet: an app's page shows how */ } finally { clearTimeout(timer); }
  }
  if (!window.isSecureContext && location.protocol !== "https:") { $("hubInsecureHint").hidden = false; toHttps(); }
  else if (/iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone) $("hubIosHint").hidden = false;
  let prompt = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); prompt = e; $("hubInstall").hidden = false; });
  $("hubInstall").addEventListener("click", async () => { if (!prompt) return; prompt.prompt(); await prompt.userChoice.catch(() => null); prompt = null; $("hubInstall").hidden = true; });
  window.addEventListener("online", () => draw(read()));
  window.addEventListener("offline", () => draw(read()));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) draw(read()); });
})();
