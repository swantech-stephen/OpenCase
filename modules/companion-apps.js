// Companion apps (issue #1134): small phone apps OpenCase hands out by QR code. Each installs from this computer,
// works with no signal (what's saved waits on the phone) and sends into a review inbox here; nothing reaches the
// case until the person accepts it. This is the shared part: the list of apps, the checks on what a phone sends,
// and the page, manifest and offline files for each app. The server side is companion-server.js, the phone side
// companion-phone.js (plus companion-<app>.js), the workspace side open-phone-apps.js and companion-inbox.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CompanionApps = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // Each app: what it's for, the item kinds it sends, the file types it may send, and the extra fields it keeps.
  const APPS = [
    {
      id: "scanner", name: "Scanner", icon: "▤",
      blurb: "Photograph papers (letters, notices, bills) into one clean PDF per document.",
      kinds: ["scan"], types: /^image\/(jpeg|png|webp|heic|heif)$/, maxFiles: 60, meta: ["pages"]
    },
    {
      id: "share", name: "Share to OpenCase", icon: "⇪", share: true,
      blurb: "Send screenshots, photos, PDFs, links and text from any app with the phone's Share button.",
      kinds: ["share"], maxFiles: 20, meta: ["url", "from"],
      types: /^(image\/(jpeg|png|webp|gif|heic|heif)|application\/pdf|video\/(mp4|quicktime|webm|3gpp)|audio\/(mpeg|mp4|aac|x-m4a|wav|x-wav|ogg|webm|amr)|text\/plain)$/
    },
    {
      id: "quicklog", name: "Quick log", icon: "◉", config: true,
      blurb: "One tap records something that keeps happening (a missed exchange, no heat, noise) with the time; each goes to the incident journal.",
      kinds: ["log"], types: /^image\/(jpeg|png|webp|heic|heif)$/, maxFiles: 4, meta: ["button"]
    }
  ];
  // Testify has its own phone link (older than this base); the shelf lists it so every phone app is in one place.
  const OTHERS = [{ id: "testify", name: "Testify", icon: "✎", blurb: "Jot what happened, #tag it and attach photos; each note is time-stamped." }];

  const LIMITS = { title: 200, text: 20000, at: 25, name: 120, fileBytes: 40 * 1024 * 1024, inboxBytes: 400 * 1024 * 1024, items: 1000, linksPerApp: 10 };

  const find = id => APPS.find(a => a.id === String(id || "")) || null;
  const validToken = t => /^[0-9a-f]{40}$/.test(String(t || ""));
  const validCid = c => /^[\w-]{8,80}$/.test(String(c || ""));
  const clip = (s, n) => String(s == null ? "" : s).replace(/\r\n?/g, "\n").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").trim().slice(0, n);

  /** A file name safe to keep: no folders or control characters */
  function fileName(raw, type, n) {
    let name = String(raw || "");
    try { name = decodeURIComponent(name); } catch { /* keep as sent */ }
    name = name.replace(/[\\/\x00-\x1f]/g, "_").trim().slice(0, LIMITS.name);
    return name || `Page ${n || 1}.${(String(type).split("/")[1] || "bin").replace("jpeg", "jpg")}`;
  }

  /** Whether this app may send a file of this type: { ok } or { error } */
  function checkFile(appId, type, size) {
    const app = find(appId);
    if (!app) return { error: "This app isn't part of OpenCase." };
    const t = String(type || "").split(";")[0].trim().toLowerCase();
    if (!app.types.test(t)) return { error: `${app.name} can't send this kind of file.` };
    if (!size) return { error: "The file was empty." };
    if (size > LIMITS.fileBytes) return { error: "The file is too large (40 MB at most)." };
    return { ok: true, type: t };
  }

  /**
   * What a phone sent, checked and trimmed: { item } or { error }. item: { kind, title, text, at, meta, files, cid }.
   * at is the phone's own clock (local time as typed there); the server adds when it arrived.
   */
  function cleanItem(appId, body) {
    const app = find(appId);
    if (!app) return { error: "This app isn't part of OpenCase." };
    const b = body && typeof body === "object" ? body : {};
    const kind = String(b.kind || app.kinds[0]);
    if (!app.kinds.includes(kind)) return { error: `${app.name} can't send that.` };
    const files = (Array.isArray(b.files) ? b.files : []).map(Number).filter(n => Number.isInteger(n) && n > 0);
    if (files.length > app.maxFiles) return { error: `At most ${app.maxFiles} files at once.` };
    const title = clip(b.title, LIMITS.title), text = clip(b.text, LIMITS.text);
    if (!files.length && !text && !title) return { error: "There's nothing to send." };
    const meta = {};
    const m = b.meta && typeof b.meta === "object" ? b.meta : {};
    for (const k of app.meta) if (m[k] != null) meta[k] = typeof m[k] === "number" ? m[k] : clip(m[k], 200);
    // Where the phone was, only if the person turned it on
    const lat = Number(m.lat), lon = Number(m.lon), acc = Number(m.acc);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      meta.lat = Math.round(lat * 1e6) / 1e6; meta.lon = Math.round(lon * 1e6) / 1e6;
      if (Number.isFinite(acc) && acc >= 0) meta.acc = Math.round(acc);
    }
    return { item: { kind, title, text, at: clip(b.at, LIMITS.at), meta, files: [...new Set(files)], cid: validCid(b.cid) ? String(b.cid) : "" } };
  }

  /**
   * The settings a phone's copy of an app keeps (set in OpenCase, read by the phone): for Quick log, its buttons.
   * Returns a clean copy; anything else is dropped.
   */
  function cleanConfig(appId, cfg) {
    const c = cfg && typeof cfg === "object" ? cfg : {};
    if (appId !== "quicklog") return {};
    const seen = new Set();
    const buttons = (Array.isArray(c.buttons) ? c.buttons : []).map(b => clip(typeof b === "string" ? b : b && b.label, 60))
      .filter(l => l && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase())).slice(0, 12);
    return { buttons: buttons.length ? buttons : QUICKLOG_DEFAULT.slice() };
  }
  const QUICKLOG_DEFAULT = ["It happened again"];

  /** Today's date on this device's clock, YYYY-MM-DD (the phone pages can't load the workspace's date helpers) */
  const localDay = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  /** One line of a Quick log tap as it reads in the incident journal */
  function logLine(item) {
    const what = clip(item && item.title, LIMITS.title) || "Logged";
    const note = clip(item && item.text, LIMITS.text);
    return note ? `${what}: ${note}` : what;
  }

  const scope = (appId, token) => `/a/${appId}/${token}/`;

  /** The home-screen manifest for one app on one phone */
  function manifest(appId, token) {
    const app = find(appId);
    const start = scope(appId, token);
    return {
      name: `${app.name} (OpenCase)`, short_name: app.name, start_url: start, scope: start, display: "standalone",
      background_color: "#f4f3ef", theme_color: "#1f3a5f",
      icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
      // An app that takes shares shows in the phone's Share sheet once installed (Android; iPhone has no web share target)
      ...(app.share ? { share_target: { action: `${start}share`, method: "POST", enctype: "multipart/form-data",
        params: { title: "title", text: "text", url: "url", files: [{ name: "files", accept: ["image/*", "application/pdf", "video/*", "audio/*", "text/plain"] }] } } } : {})
    };
  }

  /**
   * What another app shared, sorted out: { title, text, url }. Many apps put the link inside the text
   * ("Look at this https://…"), and some send the page's title as the text; the first web address found is the link.
   */
  function sharedParts({ title = "", text = "", url = "" } = {}) {
    title = clip(title, LIMITS.title); text = clip(text, LIMITS.text); url = clip(url, 2000);
    const found = /\bhttps?:\/\/[^\s<>"]+/i;
    if (!url) { const m = text.match(found); if (m) { url = m[0].replace(/[).,;!?]+$/, ""); text = text.replace(m[0], "").trim(); } }
    if (url && !/^https?:\/\//i.test(url)) url = "";
    if (text === title) text = "";
    return { title, text, url };
  }

  /** The files the app's service worker keeps so it opens with no signal (besides the page itself) */
  const offlineFiles = appId => ["/companion/companion-apps.js", "/companion/companion-phone.js", `/companion/companion-${appId}.js`, "/styles/variables.css", "/styles/phone-upload.css", "/styles/companion-phone.css", "/icons/icon-192.png"];

  /** The scripts the server may hand out under /companion/ */
  const scripts = () => ["companion-apps.js", "companion-phone.js", "companion-sw.js", ...APPS.map(a => `companion-${a.id}.js`)];

  const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  /** companion.html with the app filled in */
  function page(template, appId) {
    const app = find(appId);
    return String(template).replace(/\{\{APP\}\}/g, app.id).replace(/\{\{NAME\}\}/g, escHtml(app.name)).replace(/\{\{BLURB\}\}/g, escHtml(app.blurb));
  }

  /** How many items wait, by app: { total, byApp: { scanner: 2 } } */
  function counts(items) {
    const byApp = {};
    for (const it of items || []) byApp[it.app] = (byApp[it.app] || 0) + 1;
    return { total: (items || []).length, byApp };
  }

  /** A line saying where an item came from, for the record kept with what's accepted */
  function provenance(item, appName) {
    const bits = [`Sent from the ${appName || item.app} app on a phone`];
    if (item.at) bits.push(`saved there ${String(item.at).replace("T", " ")}`);
    if (item.receivedAt) bits.push(`received ${String(item.receivedAt).replace("T", " ").slice(0, 19)} UTC`);
    if (item.meta && item.meta.lat != null) bits.push(`at ${item.meta.lat}, ${item.meta.lon}${item.meta.acc != null ? ` (within ${item.meta.acc} m)` : ""}`);
    return `${bits.join(", ")}.`;
  }

  return { APPS, OTHERS, LIMITS, QUICKLOG_DEFAULT, sharedParts, cleanConfig, logLine, localDay, find, validToken, validCid, fileName, checkFile, cleanItem, scope, manifest, offlineFiles, scripts, page, counts, provenance };
});
