// Testify from the phone and from Memos: the phone link (a QR code for a page that stays on the home screen),
// collecting what the phone sent into the case's notes, and importing from a running Memos server. The server side
// is in server.js (/api/testify/…, /t/:token) and the phone page is testify-phone-page.js.

const tfpEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let tfpCollecting = null;

/** Adds the notes and files waiting from the phone to Testify, then clears them on the server. Returns how many notes. */
window.collectTestifyPhone = function collectTestifyPhone() {
  if (window.IS_DEMO || tfpCollecting) return tfpCollecting || Promise.resolve(0);
  tfpCollecting = (async () => {
    const res = await fetch("/api/testify/inbox");
    if (!res.ok) return 0;
    const box = await res.json();
    if (!(box.notes || []).length && !(box.files || []).length) return 0;
    const uidOf = {};
    for (const f of box.files || []) {
      const blob = await (await fetch(`/api/testify/inbox/files/${f.id}`)).blob();
      const [uid] = await testifyAttachFiles([new File([blob], f.name, { type: f.type })]);
      if (uid) uidOf[f.id] = uid;
    }
    const used = new Set();
    let added = 0;
    for (const n of box.notes || []) {
      const files = (n.files || []).map(id => { used.add(id); return uidOf[id]; }).filter(Boolean);
      const out = await addTestifyNote({ text: n.text, files, at: n.at, where: n.where, who: n.who, createdAt: n.receivedAt }, { source: "phone" });
      if (out.note) added++;
    }
    const loose = (box.files || []).filter(f => !used.has(f.id) && uidOf[f.id]).map(f => uidOf[f.id]);
    if (loose.length) { const out = await addTestifyNote({ text: "", files: loose }, { source: "phone" }); if (out.note) added++; }
    await fetch("/api/testify/inbox/done", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ notes: (box.notes || []).map(n => n.id), files: (box.files || []).map(f => f.id) }) });
    if (added) notify(`${tr("Notes from your phone added to Testify")}: ${added}`, "success");
    return added;
  })().catch(() => 0).finally(() => { tfpCollecting = null; });
  return tfpCollecting;
};

/** The phone link window: make one, show it as a QR code, make a new one, or turn it off */
window.openTestifyPhoneLink = async function openTestifyPhoneLink() {
  if (window.IS_DEMO) { notify(tr("Sign in to use Testify from your phone."), "info"); return; }
  const box = document.createElement("div");
  box.className = "phone-qr tf-phone-link";
  const draw = async (link) => {
    if (!link.on) {
      box.innerHTML = `<p>${tr("Make a link to write notes and send photos from your phone. Add it to your home screen and it opens like an app. It keeps working until you turn it off.")}</p>
        <button type="button" class="btn btn-primary tf-link-make">${tr("Make a phone link")}</button>`;
    } else {
      let svg = "";
      try { await loadQrLibrary(); const qr = qrcode(0, "M"); qr.addData(link.url); qr.make(); svg = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch { /* the address still shows */ }
      box.innerHTML = `<p>${tr("Scan this with your phone's camera, then add the page to your home screen (Share → Add to Home Screen, or the browser menu → Install).")}</p>
        ${svg ? `<div class="phone-qr-code" aria-label="${tr("QR code for the Testify link")}">${svg}</div>` : ""}
        <div class="phone-qr-url">${tfpEsc(link.url)}</div>
        ${link.loopbackOnly || link.noNetwork || link.reachable === false ? `<p class="field-hint">${tr("Your phone can't reach this address yet. Open Phone upload on the toolbar and press Let my phone connect, or set PUBLIC_URL on the server.")}</p>` : ""}
        ${link.lastUsed ? `<p class="field-hint">${tr("Last note from the phone")}: ${tfpEsc(new Date(link.lastUsed.replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(link.lastUsed) ? "" : "Z")).toLocaleString())}</p>` : ""}
        ${!link.secure && link.phoneCert ? `<p class="field-hint tf-link-cert">${tr("The first time, the phone page shows how to trust this computer's SuperSuit certificate. After that it switches to https by itself, so Testify installs as an app and opens with no signal.")} <span class="tf-link-print">${String(link.phoneCert.fingerprint || "").replace(/[^0-9A-F:]/gi, "")}</span> <button type="button" class="btn-link tf-link-https">${tr("Use an https address")}</button></p>` : ""}
        ${link.secure || link.phoneCert ? "" : `<p class="field-hint tf-link-insecure">${tr("This address isn't https, so phones only add a shortcut: they won't install the app or open it with no signal. Notes typed on the phone are still kept there until they're sent.")} <button type="button" class="btn-link tf-link-https">${tr("Use an https address")}</button></p>`}
        <p class="field-hint">${tr("Anyone with this link can add notes to this case, so keep it to yourself. A new link ends the old one.")}</p>
        <div class="tf-actions"><button type="button" class="btn tf-link-make">${tr("Make a new link")}</button><button type="button" class="btn btn-danger tf-link-off">${tr("Turn the link off")}</button></div>`;
    }
    box.querySelector(".tf-link-make").onclick = async () => {
      const res = await fetch("/api/testify/link", { method: "POST" });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) return notify(out.error || `HTTP ${res.status}`, "error");
      caseData.testifyPhoneOn = true; saveCaseState();
      draw(out);
    };
    box.querySelector(".tf-link-https")?.addEventListener("click", async () => {
      if (await openPhoneHttpsAddress()) {
        const res = await fetch("/api/testify/link").catch(() => null);
        if (res && res.ok) draw(await res.json());
      }
    });
    box.querySelector(".tf-link-off")?.addEventListener("click", async () => {
      await fetch("/api/testify/link", { method: "DELETE" });
      await collectTestifyPhone();
      caseData.testifyPhoneOn = false; saveCaseState();
      draw({ on: false });
    });
  };
  let link = { on: false };
  try { const res = await fetch("/api/testify/link"); if (res.ok) link = await res.json(); } catch { /* offline: offer to make one */ }
  await draw(link);
  await openDialog({ title: tr("Testify on your phone"), content: box, actions: [{ label: tr("Close"), value: null }] });
};

/** Brings in every memo from a running Memos server (address and access token); the token isn't kept */
window.openTestifyMemosServer = async function openTestifyMemosServer() {
  if (window.IS_DEMO) { notify(tr("Sign in to import from a Memos server."), "info"); return null; }
  const box = document.createElement("div");
  box.className = "tf-memos";
  box.innerHTML = `<p class="field-hint">${tr("Your memos come in as Testify notes, with their dates, pins and #tags. Ones already brought in are skipped. Make an access token in Memos under Settings → My account → Access tokens.")}</p>
    <label>${tr("Memos address")} <input class="field-input tf-memos-url" placeholder="http://192.168.1.20:5230" value="${tfpEsc(localStorage.getItem("testifyMemosUrl") || "")}"></label>
    <label>${tr("Access token")} <input class="field-input tf-memos-token" type="password" autocomplete="off"></label>
    <p class="tf-memos-status" aria-live="polite"></p>`;
  const go = await openDialog({ title: tr("Import from a Memos server"), content: box, actions: [{ label: tr("Cancel"), value: "cancel" }, { label: tr("Import"), value: "import", variant: "primary" }] });
  if (go !== "import") return null;
  const url = box.querySelector(".tf-memos-url").value.trim(), token = box.querySelector(".tf-memos-token").value.trim();
  try { localStorage.setItem("testifyMemosUrl", url); } catch { /* private mode */ }
  notify(tr("Reading your memos…"), "info");
  const res = await fetch("/api/testify/memos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, token }) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) { notify(out.error || `HTTP ${res.status}`, "error"); return null; }
  const n = await importTestifyMemos(out);
  notify(`${tr("Notes brought in from Memos")}: ${n.added}${n.skipped ? ` (${n.skipped} ${tr("skipped")})` : ""}`, "success");
  return n;
};

// While a case with a phone link is open, collect what the phone sends every two minutes
setInterval(() => { if (window.caseData && caseData.testifyPhoneOn && !document.hidden) collectTestifyPhone(); }, 120000);

/**
 * The https address phones use for Testify and phone upload (phones only install the app on https). The easy way is
 * Tailscale on the computer and the phone: `tailscale serve --bg <port>` prints an https://….ts.net address with a
 * real certificate. Returns true when it was saved.
 */
window.openPhoneHttpsAddress = async function openPhoneHttpsAddress() {
  let current = { url: "", fromEnv: false, thisComputer: true };
  try { const r = await fetch("/api/phone/https-address"); if (r.ok) current = await r.json(); } catch { /* offline */ }
  const port = location.port || (location.protocol === "https:" ? "443" : "80");
  const box = document.createElement("div");
  box.className = "tf-https";
  box.innerHTML = `<p>${tr("Phones install Testify as an app, and open it with no signal, only from an https address with a real certificate.")}</p>
    <p>${tr("The simplest way: install Tailscale (free) on this computer and on your phone, sign in to both, then run this on this computer:")}</p>
    <pre class="tf-https-cmd">tailscale serve --bg ${tfpEsc(port)}</pre>
    <p>${tr("It prints an address like https://your-computer.your-name.ts.net. Paste it here. Your phone reaches it wherever it has signal, not only on your Wi-Fi.")}</p>
    ${current.fromEnv ? `<p class="field-hint">${tr("PUBLIC_URL is set on the server, so that address is used instead.")}</p>` : ""}
    ${current.thisComputer ? "" : `<p class="field-hint">${tr("Set this on the computer SuperSuit runs on.")}</p>`}
    <label>${tr("https address")} <input class="field-input tf-https-url" type="url" placeholder="https://my-computer.example.ts.net" value="${tfpEsc(current.url || "")}"></label>
    <p class="tf-https-status" role="status"></p>`;
  const save = async () => {
    const res = await fetch("/api/phone/https-address", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: box.querySelector(".tf-https-url").value }) }).catch(() => null);
    const out = res ? await res.json().catch(() => ({})) : { error: tr("No connection to SuperSuit.") };
    if (!res || !res.ok) { box.querySelector(".tf-https-status").textContent = out.error || `HTTP ${res.status}`; return false; }
    notify(out.url ? tr("Phones will use the https address.") : tr("Phones will use this computer's network address."), "success");
    return true;
  };
  while (true) {
    const v = await openDialog({ title: tr("An https address for your phone"), content: box,
      actions: [{ label: tr("Cancel"), value: null }, { label: tr("Save"), value: "save", variant: "primary" }] });
    if (v !== "save") return false;
    if (await save()) return true;
  }
};
