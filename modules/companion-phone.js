// What every companion app's phone page shares (issue #1134), served at /companion/companion-phone.js and loaded by
// companion.html before the app's own script. Not imported in modules/index.js; no account: the token in the
// address is the only key.
//
// Companion.save(item, files) keeps the item and its files in this phone's storage (IndexedDB, so photos fit), then
// sends them: each file first, then the item naming them. With no signal they wait and go when the phone is back
// online or the app is opened again. Every send carries a client id, so a send repeated after a lost answer isn't
// kept twice. It also offers Install, moves to SuperSuit's https address when the phone trusts it, and lists what
// was sent.
(function () {
  const parts = location.pathname.replace(/\/+$/, "").split("/");
  const token = parts.pop(), app = parts.pop();
  const $ = id => document.getElementById(id);
  const SENT_KEY = `companion-${token}-sent`;
  const listeners = [];
  let linkOff = false;

  // ---- Storage ----
  let dbp = null;
  const idb = () => dbp || (dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(`opencase-companion-${token}`, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("outbox", { keyPath: "cid" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
  const tx = async (mode, fn) => {
    const db = await idb();
    return new Promise((resolve, reject) => {
      const t = db.transaction("outbox", mode), store = t.objectStore("outbox");
      const out = fn(store);
      t.oncomplete = () => resolve(out && "result" in out ? out.result : undefined);
      t.onerror = () => reject(t.error);
    });
  };
  const waiting = async () => ((await tx("readonly", s => s.getAll())) || []).sort((a, b) => a.createdAt - b.createdAt);
  const put = rec => tx("readwrite", s => s.put(rec));
  const drop = cid => tx("readwrite", s => s.delete(cid));
  // only its own rows: an older Home inventory kept its items under this key too
  const sentList = () => { try { return (JSON.parse(localStorage.getItem(SENT_KEY)) || []).filter(e => e && typeof e.title === "string" && e.at); } catch { return []; } };
  const addSent = e => { try { localStorage.setItem(SENT_KEY, JSON.stringify([e, ...sentList()].slice(0, 40))); } catch { /* private mode */ } };

  const status = t => { $("cpStatus").textContent = t || ""; };
  const cid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const localNow = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const label = r => r.title || (r.text ? r.text.slice(0, 80) : `${r.files.length} file${r.files.length === 1 ? "" : "s"}`);

  async function draw() {
    let w = [];
    try { w = await waiting(); } catch { /* storage blocked */ }
    const ul = $("cpSent");
    ul.innerHTML = "";
    [...w.map(r => ({ title: label(r), waiting: true })), ...sentList()].slice(0, 30).forEach(e => {
      const li = document.createElement("li");
      li.className = e.waiting ? "is-waiting" : e.failed ? "is-failed" : "";
      li.textContent = e.title;
      const small = document.createElement("small");
      small.textContent = e.waiting ? "Waiting to send" : e.failed ? `Not sent: ${e.failed}` : `Sent ${new Date(e.at).toLocaleString()}`;
      li.appendChild(small);
      ul.appendChild(li);
    });
    $("cpNet").textContent = linkOff ? "Link off" : !navigator.onLine ? "Offline" : w.length ? `${w.length} waiting` : "";
    listeners.forEach(fn => { try { fn({ waiting: w.length }); } catch { /* the app's own */ } });
  }

  // ---- Sending ----
  const final = (res, out) => { const e = new Error(out.error || `Error ${res.status}`); e.final = res.status !== 413 && res.status < 500; e.off = res.status === 404; e.resend = !!out.resend; return e; };
  async function sendFile(rec, i) {
    const f = rec.files[i];
    const res = await fetch(`/api/a/${token}/file`, { method: "POST", headers: { "Content-Type": f.type || "application/octet-stream", "X-File-Name": encodeURIComponent(f.name || ""), "X-Cid": `${rec.cid}-f${i}` }, body: f.blob });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw final(res, out);
    f.id = out.id;
    await put(rec);
  }
  async function sendItem(rec) {
    const res = await fetch(`/api/a/${token}/item`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: rec.kind, title: rec.title, text: rec.text, at: rec.at, meta: rec.meta, files: rec.files.map(f => f.id), cid: rec.cid }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw final(res, out);
    return out;
  }

  // One send at a time. Asking while one runs (a new save, the signal coming back) makes it go round again, so
  // nothing saved meanwhile waits for the next tap; callers get the promise of the whole run.
  let flushing = null, again = false;
  async function pass() {
    let sent = 0;
    for (const rec of await waiting()) {
      try {
        for (let i = 0; i < rec.files.length; i++) if (!rec.files[i].id) await sendFile(rec, i);
        const out = await sendItem(rec);
        await drop(rec.cid);
        addSent({ title: label(rec), at: out.at });
        sent++;
      } catch (err) {
        if (err.off) { linkOff = true; $("cpOff").hidden = false; break; }
        if (err.resend) { rec.files.forEach(f => { f.id = null; }); await put(rec); break; }
        if (err.final) { await drop(rec.cid); addSent({ title: label(rec), at: new Date().toISOString(), failed: err.message }); continue; }
        break;   // no signal, or the computer is busy: try again later
      }
    }
    return sent;
  }
  function flush() {
    if (flushing) { again = true; return flushing; }
    flushing = (async () => {
      let sent = 0;
      do { again = false; sent += await pass(); } while (again && navigator.onLine && !linkOff);
      await draw();
      return sent;
    })().catch(() => 0).finally(() => { flushing = null; });
    return flushing;
  }

  const where = () => new Promise(resolve => {
    if (!$("cpWhere").checked || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(p => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }), () => resolve(null), { timeout: 6000, maximumAge: 60000 });
  });

  /** Keeps an item and its files on this phone, then tries to send: resolves "sent" or "waiting" */
  async function save(item, files = [], { kept } = {}) {
    const pos = await where();
    const rec = { cid: cid(), createdAt: Date.now(), at: localNow(), kind: item.kind || "", title: item.title || "", text: item.text || "",
      meta: { ...(item.meta || {}), ...(pos || {}) }, files: files.map((f, i) => ({ name: f.name || `Page ${i + 1}.jpg`, type: f.type || "image/jpeg", blob: f, id: null })) };
    await put(rec);
    if (kept) await kept();   // it's in the outbox now: the caller can let go of its own copy before the upload
    status("Saving…");
    await draw();
    await flush();
    const still = (await waiting()).some(r => r.cid === rec.cid);
    status(linkOff ? "This link was turned off. It's kept on this phone." : still ? "No signal. It's kept on this phone and sends when you're back online." : "Sent ✓ It's waiting in SuperSuit for you to look at.");
    return still ? "waiting" : "sent";
  }

  // ---- Install, and https when the phone trusts this computer's certificate ----
  let installEvent = null;
  // Opened from the Phone apps home (#1162): a way back to it, and no second icon to install
  const home = (() => {
    try {
      const at = localStorage.getItem("companion-hub") || "";
      const apps = JSON.parse(localStorage.getItem(`companion-hub-${at.replace(/\/+$/, "").split("/").pop()}`)) || [];
      return apps.some(a => a && a.token === token) ? at : "";
    } catch { return ""; }
  })();
  if (home) {
    const back = document.createElement("a");
    back.className = "cp-home"; back.href = home; back.textContent = "← All apps";
    document.querySelector(".cp-head").before(back);
  }
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); if (home) return; installEvent = e; $("cpInstall").hidden = false; });
  $("cpInstall").addEventListener("click", async () => { if (!installEvent) return; installEvent.prompt(); await installEvent.userChoice.catch(() => {}); installEvent = null; $("cpInstall").hidden = true; });
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) && !standalone) $("cpIosHint").hidden = false;

  // Each address keeps its own storage, so move to https only once nothing is waiting here
  async function tryHttps(info) {
    const target = `https://${location.hostname}:${info.httpsPort}`;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000);
    try { const r = await fetch(`${target}/api/phone-cert/ping`, { signal: ctl.signal, cache: "no-store" }); if (!r.ok) return false; }
    catch { return false; } finally { clearTimeout(timer); }
    await flush();
    if ((await waiting()).length) return false;
    location.replace(`${target}${location.pathname}${location.search}`);
    return true;
  }
  async function secureSetup() {
    if (window.isSecureContext || location.protocol === "https:") return;
    // A one-time link (a witness's) isn't installed, so don't ask them to trust a certificate
    const me = CompanionApps.find(document.body.dataset.app);
    if (me && me.perLink) return;
    let info = null;
    try { info = await (await fetch("/api/phone-cert/info", { cache: "no-store" })).json(); } catch { info = null; }
    if (!info || !info.httpsPort) { $("cpInsecureHint").hidden = false; return; }
    if (await tryHttps(info)) return;
    $("cpCertPrint").textContent = info.fingerprint || "";
    if (/iPhone|iPad|iPod/.test(navigator.userAgent)) { const d = $("cpCert").querySelectorAll("details"); d[0].open = false; d[1].open = true; }
    $("cpCert").hidden = false;
    $("cpCertCheck").addEventListener("click", async () => {
      $("cpCertStatus").textContent = "Checking…";
      if (!(await tryHttps(info))) $("cpCertStatus").textContent = "Your phone doesn't trust it yet, or something is still waiting to send. Finish the steps above, then try again.";
    });
  }

  $("cpWhere").checked = localStorage.getItem(`companion-${token}-where`) === "1";
  $("cpWhere").addEventListener("change", () => { try { localStorage.setItem(`companion-${token}-where`, $("cpWhere").checked ? "1" : "0"); } catch { /* private mode */ } });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  window.addEventListener("online", () => { draw(); flush(); });
  // A backstop for phones that don't say when the signal is back
  setInterval(async () => { if (navigator.onLine && !linkOff && (await waiting()).length) flush(); }, 30000);
  window.addEventListener("offline", draw);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) flush(); });
  // A helper's link (#1141): say plainly whose inbox this is and that they can't see the case
  const showHelper = name => {
    if (!name || $("cpHelper")) return;
    const p = document.createElement("p");
    p.id = "cpHelper"; p.className = "cp-helper";
    p.textContent = `You're helping as ${name}. What you send goes to the SuperSuit inbox of the person you're helping, marked as from you; you can't see their case.`;
    $("cpApp").before(p);
  };
  try { showHelper(localStorage.getItem(`companion-${token}-helper`)); } catch { /* private mode */ }
  fetch(`/api/a/${token}/ping`, { cache: "no-store" }).then(r => { if (r.status === 404) { linkOff = true; $("cpOff").hidden = false; draw(); return null; } return r.ok ? r.json() : null; })
    .then(out => { if (out && out.helper) { try { localStorage.setItem(`companion-${token}-helper`, out.helper); } catch { /* private mode */ } showHelper(out.helper); } }).catch(() => {});
  secureSetup();
  draw().then(flush);

  window.Companion = { token, app, save, flush, status, waiting: async () => (await waiting()).length, onChange: fn => listeners.push(fn) };
})();
