// The Phone apps home's script (#1162), served at /companion/companion-hub.js for companion-hub.html. It asks SuperSuit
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

  // ---- Reminders (#1169): SuperSuit on the computer sends them through this phone's push service ----
  const remind = { prefs: null, choices: [], key: "" };
  const say = t => { $("hubRemindStatus").textContent = t || ""; };
  const keyBytes = k => { const s = atob(k.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (k.length % 4)) % 4)); return Uint8Array.from(s, c => c.charCodeAt(0)); };
  const pushReady = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext;
  function drawRemind(on) {
    $("hubRemindOn").checked = on;
    $("hubRemindOpts").hidden = !on;
    const p = remind.prefs;
    $("hubRemindDays").innerHTML = remind.choices.map(n => `<label class="hub-check"><input type="checkbox" name="hubDay" value="${n}"${p.days.includes(n) ? " checked" : ""}> ${n} day${n === 1 ? "" : "s"}</label>`).join("");
    $("hubRemindMorning").checked = p.morning;
    $("hubRemindTitles").checked = p.showTitle;
  }
  const prefsNow = () => ({ days: [...document.querySelectorAll('input[name="hubDay"]:checked')].map(i => Number(i.value)), morning: $("hubRemindMorning").checked, showTitle: $("hubRemindTitles").checked });
  async function saveRemind(subscription) {
    const r = await fetch(`/api/a/${token}/reminders`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefs: prefsNow(), ...(subscription ? { subscription } : {}) }) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(out.error || `HTTP ${r.status}`);
    remind.prefs = out.prefs;
    return out;
  }
  async function turnOn() {
    if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications are blocked for this app. Allow them in the phone's settings, then try again.");
    const reg = await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(remind.key) });
    await saveRemind(sub.toJSON ? sub.toJSON() : sub);
  }
  async function turnOff() {
    try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch { /* already gone */ }
    await fetch(`/api/a/${token}/reminders`, { method: "DELETE" });
  }
  fetch(`/api/a/${token}/reminders`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(out => {
    if (!out) return;
    Object.assign(remind, { prefs: out.prefs, choices: out.choices, key: out.key });
    $("hubRemind").hidden = false;
    if (!pushReady()) {
      $("hubRemindOn").disabled = true;
      $("hubRemindWhy").hidden = false;
      $("hubRemindWhy").textContent = /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone
        ? "On an iPhone, reminders work once Phone apps is on the home screen (Share, then Add to Home Screen) and opened from there."
        : "Reminders need the https address. Open any app once to set it up, then come back here.";
    }
    drawRemind(out.on);
    if (out.lastError) say(`The last reminder didn't go through: ${out.lastError}`);
  }).catch(() => {});
  $("hubRemindOn").addEventListener("change", async e => {
    const on = e.target.checked;
    say(on ? "Turning reminders on…" : "");
    try { if (on) { await turnOn(); say("Reminders are on. Send a test to check."); } else { await turnOff(); say("Reminders are off."); } drawRemind(on); }
    catch (err) { drawRemind(!on); say(err.message); }
  });
  $("hubRemindOpts").addEventListener("change", () => { saveRemind().then(() => say("Saved.")).catch(err => say(err.message)); });
  $("hubRemindTest").addEventListener("click", async () => {
    say("Sending a test…");
    const r = await fetch(`/api/a/${token}/reminders/test`, { method: "POST" }).catch(() => null);
    const out = r ? await r.json().catch(() => ({})) : { error: "No signal." };
    say(r && r.ok ? "Sent. It should show on this phone in a moment." : out.error || "Couldn't send it.");
  });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  // The home keeps nothing waiting, so it moves to SuperSuit's https address as soon as this phone trusts it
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
