// Installable app (issue #350): registers the service worker, offers Install, shows deadline and docket reminders
// with the browser's own notifications (AppNotify, app-notify.js; no push service), tells you when subagent work
// finishes while the app is in the background, and runs the home screen icon's quick actions (?action=...).

window.pwaState = { installPrompt: null, registration: null, installed: window.matchMedia?.("(display-mode: standalone)").matches || false };

window.addEventListener("beforeinstallprompt", ev => { ev.preventDefault(); pwaState.installPrompt = ev; });
window.addEventListener("appinstalled", () => { pwaState.installed = true; pwaState.installPrompt = null; notify(tr("SuperSuit is installed. Open it from your home screen or apps."), "success"); });

/** Registers the service worker where the browser allows one (https, or this computer) */
window.registerAppWorker = async function registerAppWorker() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return null;
  if (navigator.webdriver && !window.__allowServiceWorker) return null;
  if (window.STATIC_DEMO) return null;  // the GitHub Pages demo has no /sw.js at the site root  // automated tests route the CDN themselves
  try {
    pwaState.registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    return pwaState.registration;
  } catch (err) {
    console.warn("Service worker not registered:", err);
    return null;
  }
};

window.installApp = async function installApp() {
  if (pwaState.installPrompt) {
    pwaState.installPrompt.prompt();
    const choice = await pwaState.installPrompt.userChoice.catch(() => null);
    pwaState.installPrompt = null;
    return choice && choice.outcome;
  }
  const secure = window.isSecureContext;
  await openDialog({
    title: tr("Install SuperSuit as an app"),
    message: pwaState.installed ? tr("SuperSuit is already running as an installed app.") : "",
    content: (() => {
      const d = document.createElement("div");
      d.innerHTML = `
        <ul class="pwa-steps">
          <li><strong>${esc(tr("iPhone or iPad (Safari):"))}</strong> ${esc(tr("tap Share, then Add to Home Screen."))}</li>
          <li><strong>${esc(tr("Android (Chrome):"))}</strong> ${esc(tr("open the ⋮ menu, then Install app or Add to Home screen."))}</li>
          <li><strong>${esc(tr("Computer (Chrome or Edge):"))}</strong> ${esc(tr("click the install icon at the right end of the address bar."))}</li>
        </ul>
        ${secure ? "" : `<p class="field-hint">${esc(tr("This address isn't secure (https), so the browser won't install it or keep it for offline use. On the computer running SuperSuit, open it at localhost; on a phone, it needs an https address."))}</p>`}`;
      return d;
    })(),
    actions: [{ label: tr("Close"), value: "close" }]
  });
  return "instructions";
};

// --- Notifications -------------------------------------------------------------------------------------------
const NOTIFY_KEY = "opencase-notify";
const sentKey = () => `opencase-notified:${caseStorageKey || "local"}`;
window.appNotificationsOn = () => { try { return localStorage.getItem(NOTIFY_KEY) === "on" && "Notification" in window && Notification.permission === "granted"; } catch { return false; } };

window.showAppNotification = async function showAppNotification(title, body, tag = "") {
  if (!appNotificationsOn()) return false;
  const opts = { body, tag: tag || undefined, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: "/" } };
  try {
    if (pwaState.registration && pwaState.registration.showNotification) await pwaState.registration.showNotification(title, opts);
    else new Notification(title, opts);
    return true;
  } catch { return false; }
};

/** Shows any reminders that are due and haven't been shown yet; returns them */
window.checkAppNotifications = async function checkAppNotifications({ now = new Date() } = {}) {
  if (!appNotificationsOn() || !caseStateLoaded) return [];
  let sent = [];
  try { sent = JSON.parse(localStorage.getItem(sentKey()) || "[]"); } catch {}
  const due = AppNotify.due(caseData, { now, sent });
  for (const n of due) await showAppNotification(tr(n.title), n.body, n.tag);
  if (due.length) localStorage.setItem(sentKey(), JSON.stringify(AppNotify.trim(sent.concat(due.map(n => n.key)))));
  return due;
};

window.setAppNotifications = async function setAppNotifications(on) {
  if (!on) { localStorage.setItem(NOTIFY_KEY, "off"); return "off"; }
  if (!("Notification" in window)) throw new Error(tr("This browser can't show notifications."));
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") { localStorage.setItem(NOTIFY_KEY, "off"); throw new Error(tr("Notifications are blocked for this site. Allow them in the browser's site settings, then try again.")); }
  localStorage.setItem(NOTIFY_KEY, "on");
  await checkAppNotifications();
  return "on";
};

window.openAppNotifications = function openAppNotifications() {
  const d = document.createElement("div");
  d.className = "pwa-notify";
  const draw = (msg = "") => {
    d.innerHTML = `
      <p class="field-hint">${esc(tr("Reminders from this browser, shown while SuperSuit is open (or installed and in the background): deadlines 7, 3 and 1 days before, new docket entries, and subagent work finishing. They come from your own computer or phone; no push service or outside server is used."))}</p>
      <label><input type="checkbox" data-notify ${appNotificationsOn() ? "checked" : ""}> ${esc(tr("Show reminders on this device"))}</label>
      ${msg ? `<p class="field-hint">${esc(msg)}</p>` : ""}`;
    d.querySelector("[data-notify]").onchange = async e => {
      try { await setAppNotifications(e.target.checked); draw(e.target.checked ? tr("Reminders are on.") : tr("Reminders are off.")); }
      catch (err) { draw(err.message); }
    };
  };
  draw();
  return openDialog({ title: tr("App notifications"), content: d, actions: [{ label: tr("Close"), value: "close" }] });
};

// Subagent work finishing while the app is in the background
window.watchPoolForNotifications = function watchPoolForNotifications() {
  if (!window.agentPool || watchPoolForNotifications.on) return;
  watchPoolForNotifications.on = true;
  let busy = false;
  agentPool.subscribe(() => {
    const c = agentPool.counts();
    const now = c.running + c.waiting > 0;
    if (busy && !now && document.hidden) showAppNotification(tr("Subagents finished"), tr("The AI work you started is done. Open SuperSuit to review it."), "subagents");
    busy = now;
  });
};

// --- Quick actions from the home screen icon -----------------------------------------------------------------
window.runAppAction = function runAppAction(action) {
  if (action === "journal") return openTestify();   // the journal is part of Testify
  if (action === "deadlines") return openDeadlines();
  if (action === "photo") {
    const d = document.createElement("div");
    d.innerHTML = `<button type="button" class="btn btn-primary">${esc(tr("Take or choose a photo"))}</button>`;
    d.querySelector("button").onclick = () => { d.closest("dialog")?.close(); document.getElementById("fileInput")?.click(); };
    return openDialog({ title: tr("Add photos"), content: d, actions: [{ label: tr("Close"), value: "close" }] });
  }
  return null;
};

window.startAppFeatures = function startAppFeatures() {
  registerAppWorker();
  watchPoolForNotifications();
  checkAppNotifications();
  if (typeof resumeNightShift === "function") setTimeout(() => resumeNightShift(), 3000);
  if (typeof offerInterruptedRuns === "function") setTimeout(() => offerInterruptedRuns(), 3500);
  setInterval(() => checkAppNotifications(), 60 * 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkAppNotifications(); });
  const action = new URLSearchParams(location.search).get("action");
  if (action) {
    history.replaceState(null, "", location.pathname);
    setTimeout(() => runAppAction(action), 0);
  }
};
