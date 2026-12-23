// Testify's phone app (testify-phone.html at /t/<token>/), loaded without an account: the token in the address is
// the only key. Built to jot fast: it opens on an empty note, files are sent as they're picked, and a note that
// can't be sent (no signal) waits in this phone's storage and goes when the phone is back online. It installs to
// the home screen (manifest + testify-sw.js) and opens with no signal. Not imported in modules/index.js.
(function () {
  const token = location.pathname.replace(/\/+$/, "").split("/").pop();
  const KEY = `testify-${token}`;
  const $ = id => document.getElementById(id);
  const blank = () => ({ sent: [], waiting: [], tags: [] });
  const store = {
    get: () => { try { return { ...blank(), ...JSON.parse(localStorage.getItem(KEY)) }; } catch { return blank(); } },
    set: v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ } }
  };
  const update = fn => { const s = store.get(); fn(s); s.sent = s.sent.slice(0, 50); store.set(s); draw(); };
  let attached = [];
  const status = t => { $("tfStatus").textContent = t; };
  const tagsOf = t => [...String(t).matchAll(/(^|\s)#([\p{L}_][\p{L}\p{N}_\-/]{0,60})/gu)].map(m => m[2].toLowerCase());

  function draw() {
    const s = store.get();
    const ul = $("tfSent");
    ul.innerHTML = "";
    [...s.waiting.map(n => ({ ...n, waiting: true })), ...s.sent].slice(0, 30).forEach(n => {
      const li = document.createElement("li");
      li.className = n.waiting ? "is-waiting" : "";
      li.textContent = n.text || `(${n.files.length} file${n.files.length === 1 ? "" : "s"})`;
      const small = document.createElement("small");
      small.textContent = n.waiting ? "Waiting for a signal" : `Sent ${new Date(n.at).toLocaleString()}`;
      li.appendChild(small);
      ul.appendChild(li);
    });
    // The tags used most on this phone, one tap to add
    const tags = $("tfTags");
    tags.innerHTML = "";
    s.tags.slice(0, 8).forEach(t => {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = `#${t}`;
      b.onclick = () => { const ta = $("tfText"); ta.value = `${ta.value.replace(/\s*$/, "")}${ta.value.trim() ? " " : ""}#${t} `; ta.focus(); };
      tags.appendChild(b);
    });
    $("tfNet").textContent = navigator.onLine ? "" : "Offline";
  }

  async function sendFile(file) {
    const li = document.createElement("li");
    li.innerHTML = '<span class="phone-upload-name"></span><span class="phone-upload-state">Sending…</span>';
    li.firstChild.textContent = file.name || "Photo";
    $("tfAttached").appendChild(li);
    try {
      const res = await fetch(`/api/t/${token}/file`, { method: "POST", headers: { "Content-Type": file.type || "application/octet-stream", "X-File-Name": encodeURIComponent(file.name || "") }, body: file });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || (res.status === 413 ? "The file is too large (25 MB at most)." : `Error ${res.status}`));
      li.className = "is-sent"; li.lastChild.textContent = "Attached ✓";
      attached.push(out.id);
    } catch (err) {
      li.className = "is-failed"; li.lastChild.textContent = err.message === "Failed to fetch" ? "No signal: attach it again later" : err.message;
    }
  }
  ["tfCamera", "tfVoice", "tfPick"].forEach(id => $(id).addEventListener("change", async ev => {
    const files = [...ev.target.files];
    ev.target.value = "";
    for (const f of files) await sendFile(f);
  }));

  async function post(note) {
    const res = await fetch(`/api/t/${token}/note`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: note.text, files: note.files, at: note.at, where: note.where || "", who: note.who || "", cid: note.cid }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(out.error || `Error ${res.status}`); e.final = res.status !== 413 && res.status < 500; throw e; }
    return out;
  }

  // Sends the notes waiting on this phone, one at a time; one run at once
  let flushing = false;
  async function flush() {
    if (flushing || !store.get().waiting.length) return;
    flushing = true;
    let sent = 0;
    for (const n of store.get().waiting) {
      try {
        const out = await post(n);
        update(s => { s.waiting = s.waiting.filter(w => w.cid !== n.cid); s.sent.unshift({ text: n.text, files: n.files, at: out.at }); });
        sent++;
      } catch (err) {
        if (err.final) update(s => { s.waiting = s.waiting.filter(w => w.cid !== n.cid); });
        else break;
      }
    }
    flushing = false;
    if (sent && !store.get().waiting.length) status("Notes that were waiting have been sent ✓");
  }

  // Where the phone is, as Quick log writes it; asked for only when the button is pressed
  $("tfHere").onclick = () => {
    if (!navigator.geolocation) { status("This phone's browser can't give its location."); return; }
    status("Finding where you are…");
    navigator.geolocation.getCurrentPosition(
      p => { $("tfWhere").value = `${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}${p.coords.accuracy != null ? ` (within ${Math.round(p.coords.accuracy)} m)` : ""}`; status(""); },
      () => status("The location wasn't allowed or couldn't be found. Type the place instead."),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  };

  $("tfForm").addEventListener("submit", async ev => {
    ev.preventDefault();
    const text = $("tfText").value.trim();
    if (!text && !attached.length) { status("Write something first."); return; }
    const local = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    // When it happened (the time of writing unless another is given), where and who was there: kept with the note
    // while it waits for a signal, like its words
    const where = $("tfWhere").value.trim().slice(0, 300), who = $("tfWho").value.trim().slice(0, 600);
    const note = { text, files: attached, at: $("tfAt").value || local, ...(where ? { where } : {}), ...(who ? { who } : {}), cid: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}` };
    $("tfText").value = ""; attached = []; $("tfAttached").innerHTML = "";
    $("tfAt").value = ""; $("tfWhere").value = ""; $("tfWho").value = ""; $("tfMore").open = false;
    update(s => {
      const counts = new Map(s.tags.map((t, i) => [t, s.tags.length - i]));
      tagsOf(text).forEach(t => counts.set(t, (counts.get(t) || 0) + 100));
      s.tags = [...counts].sort((a, b) => b[1] - a[1]).map(([t]) => t).slice(0, 20);
      s.waiting.push(note);
    });
    status("Saving…");
    await flush();
    if (store.get().waiting.some(w => w.cid === note.cid)) status("No signal. The note is kept on this phone and sends when you're back online.");
    else if (store.get().sent[0] && store.get().sent[0].text === text) status("Saved ✓");
    $("tfText").focus();
  });

  // Install to the home screen: Android/desktop show a button; iPhone gets the Share hint
  let installEvent = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvent = e; $("tfInstall").hidden = false; });
  $("tfInstall").addEventListener("click", async () => { if (!installEvent) return; installEvent.prompt(); await installEvent.userChoice.catch(() => {}); installEvent = null; $("tfInstall").hidden = true; });
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (/iPhone|iPad|iPod/.test(navigator.userAgent) && !standalone) $("tfIosHint").hidden = false;
  // Phones only install the app and keep the page for no-signal use on https (a secure context). On plain http, move to
  // SuperSuit's own https address when the phone trusts its certificate (phone-cert.js), carrying any notes still
  // waiting (each address keeps its own storage); otherwise show how to trust it once.
  const carried = /^#carry=/.test(location.hash) ? (() => { try { return JSON.parse(decodeURIComponent(location.hash.slice(7))); } catch { return []; } })() : [];
  if (carried.length || /^#carry=/.test(location.hash)) {
    update(s => { const have = new Set(s.waiting.map(w => w.cid)); carried.filter(n => n && n.cid && !have.has(n.cid)).forEach(n => s.waiting.push(n)); });
    history.replaceState(null, "", location.pathname + location.search);
  }
  async function tryHttps(info) {
    const target = `https://${location.hostname}:${info.httpsPort}`;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 4000);
    try {
      const r = await fetch(`${target}/api/phone-cert/ping`, { signal: ctl.signal, cache: "no-store" });
      if (!r.ok) return false;
    } catch { return false; } finally { clearTimeout(timer); }
    await flush();
    const left = store.get().waiting;
    location.replace(`${target}${location.pathname}${location.search}${left.length ? `#carry=${encodeURIComponent(JSON.stringify(left))}` : ""}`);
    return true;
  }
  async function secureSetup() {
    if (window.isSecureContext || location.protocol === "https:") return;
    let info = null;
    try { info = await (await fetch("/api/phone-cert/info", { cache: "no-store" })).json(); } catch { info = null; }
    if (!info || !info.httpsPort) { if (!window.isSecureContext) $("tfInsecureHint").hidden = false; return; }
    if (await tryHttps(info)) return;
    $("tfCertPrint").textContent = info.fingerprint || "";
    if (/iPhone|iPad|iPod/.test(navigator.userAgent)) { const d = $("tfCert").querySelectorAll("details"); d[0].open = false; d[1].open = true; }
    $("tfCert").hidden = false;
    $("tfCertCheck").addEventListener("click", async () => {
      $("tfCertStatus").textContent = "Checking…";
      if (!(await tryHttps(info))) $("tfCertStatus").textContent = "Your phone doesn't trust it yet. Finish the steps above, then try again.";
    });
  }
  secureSetup();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  window.addEventListener("online", () => { draw(); flush(); });
  window.addEventListener("offline", draw);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) flush(); });
  draw(); flush();
})();
