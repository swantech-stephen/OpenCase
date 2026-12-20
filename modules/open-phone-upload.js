// Function Module: openPhoneUpload — the toolbar's Phone upload button (issue #204). Opens a 30-minute upload link
// on the server, shows it as a QR code to scan with the phone's camera, and while the dialog is open adds each
// file the phone sends as evidence (handleFiles, like a file dropped on the page). Closing the dialog ends the link.
const QR_LIB_URL = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";

window.loadQrLibrary = loadQrLibrary;
function loadQrLibrary() {
  if (window.qrcode) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = QR_LIB_URL;
    script.onload = resolve;
    script.onerror = () => reject(new Error("the QR code library didn't load"));
    document.head.appendChild(script);
  });
}

window.openPhoneUpload = async function openPhoneUpload() {
  if (IS_DEMO) { notify("Sign in to add photos from a phone.", "info"); return; }
  let link;
  try {
    const res = await fetch("/api/phone-upload", { method: "POST" });
    link = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(link.error || `HTTP ${res.status}`);
    await loadQrLibrary();
  } catch (err) {
    notify(`Couldn't open a link for your phone: ${err.message}`, "error");
    return;
  }
  const qr = qrcode(0, "M");
  qr.addData(link.url);
  qr.make();
  // The server swaps localhost for this computer's network address; say so when the phone still can't reach it.
  const hint = link.loopbackOnly
    ? (link.canOpen
      ? "Your phone can't reach SuperSuit yet: right now it only accepts connections from this computer. Press the button to let devices on your Wi-Fi reach it (they still have to use this link or sign in), and make sure your phone is on the same Wi-Fi."
      : "Your phone can't reach SuperSuit yet: the server only accepts connections from the computer it runs on. Turn on phone access there, or restart it with HOST=0.0.0.0 (or set PUBLIC_URL), and make sure your phone is on the same Wi-Fi.")
    : link.noNetwork || link.reachable === false
      ? "This address only works on this computer. Connect to Wi-Fi, or set PUBLIC_URL on the server, so your phone can reach it."
      : "";
  const box = document.createElement("div");
  box.className = "phone-qr";
  box.innerHTML = `
    <p>Scan this with your phone's camera, then take or pick photos. They're added here as evidence.</p>
    <div class="phone-qr-code" aria-label="QR code for the upload link">${qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true })}</div>
    <div class="phone-qr-url">${esc(link.url)}</div>
    ${hint ? `<p class="field-hint phone-qr-hint">${esc(hint)}</p>` : ""}
    ${link.canOpen ? `<button type="button" class="btn btn-primary phone-network-on">Let my phone connect</button>` : ""}
    ${link.networkOn ? `<p class="field-hint phone-network-note">Devices on your network can reach SuperSuit's sign-in page. <button type="button" class="btn btn-link phone-network-off">Turn off</button></p>` : ""}
    ${link.networkOn || (link.others || []).length ? `<details class="phone-qr-help"><summary>Phone can't open it?</summary>
      <ul>
        <li>Your phone must be on the same Wi-Fi as this computer (not mobile data or a guest network).</li>
        ${(link.others || []).length ? `<li>This computer has more than one network address. Type one of these into your phone's browser instead:<ul class="phone-qr-others">${link.others.map(u => `<li><code>${esc(u)}</code></li>`).join("")}</ul></li>` : ""}
        <li>On Windows, the firewall may be blocking it: open <strong>Windows Security → Firewall &amp; network protection → Allow an app through firewall</strong>, and tick <strong>Private</strong> for Node.js (or SuperSuit). Your Wi-Fi should be set to a <strong>Private</strong> network in its settings.</li>
      </ul></details>` : ""}
    <p class="phone-qr-status" aria-live="polite">Waiting for your phone…</p>
    <small class="field-hint">The link lasts 30 minutes and ends when you close this window.</small>`;
  const status = box.querySelector(".phone-qr-status");
  // Phone access on the network (server.js): turning it on or off closes this window and opens a fresh link
  let reopen = false;
  const network = async (method, btn) => {
    btn.disabled = true;
    try {
      const res = await fetch("/api/phone-network", { method });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
      reopen = method === "POST";
      notify(method === "POST" ? `Phone access is on: ${out.address}` : "Phone access on the network is off.", "info");
      const dlg = box.closest("dialog");
      if (dlg) dlg.querySelector("button[value='close']")?.click();
    } catch (err) {
      btn.disabled = false;
      notify(`Couldn't change phone access: ${err.message}`, "error");
    }
  };
  box.querySelector(".phone-network-on")?.addEventListener("click", ev => network("POST", ev.currentTarget));
  box.querySelector(".phone-network-off")?.addEventListener("click", ev => network("DELETE", ev.currentTarget));
  let next = 0, nextEntry = 0, added = 0, entriesAdded = 0, busy = false, done = false;
  const uidOfFile = {}; // phone file index -> the exhibit it became, for journal entries that attach it
  const poll = async () => {
    if (busy || done) return;
    busy = true;
    try {
      const res = await fetch(`/api/phone-upload/${link.token}?after=${next}&afterEntry=${nextEntry}`);
      if (!res.ok) { status.textContent = "The link has ended. Close this window and open a new one."; done = true; return; }
      const { files, entries = [] } = await res.json();
      for (const f of files) {
        if (done) break;
        status.textContent = `Adding ${f.name}…`;
        const blob = await (await fetch(`/api/phone-upload/${link.token}/files/${f.index}`)).blob();
        const before = new Set(CaseDocs.exhibits(caseData));
        await handleFiles([new File([blob], f.name, { type: f.type })], "exhibits");
        const made = CaseDocs.exhibits(caseData).find(x => !before.has(x));
        if (made) uidOfFile[f.index] = journalExhibitUid(made);
        next = f.index + 1;
        added++;
      }
      // Journal entries written on the phone (#313), with the files they attach, time-stamped when they arrived
      for (const e of entries) {
        if (done) break;
        await addJournalEntry({ text: e.text, at: e.at, where: e.where, who: e.who, exhibits: (e.files || []).map(i => uidOfFile[i]).filter(Boolean) }, { source: "phone", now: new Date(e.receivedAt) });
        nextEntry = e.index + 1;
        entriesAdded++;
      }
      if (entriesAdded) status.textContent = `Added ${entriesAdded} journal entr${entriesAdded === 1 ? "y" : "ies"}${added ? ` and ${added} file${added === 1 ? "" : "s"}` : ""}. Send more, or close this window.`;
      else if (added) status.textContent = `Added ${added} file${added === 1 ? "" : "s"} as evidence. Send more, or close this window.`;
    } catch {
      // A missed poll is retried on the next tick
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(poll, 2000);
  await openDialog({ title: "Add photos from phone", content: box, actions: [{ label: "Close", value: "close" }] });
  done = true;
  clearInterval(timer);
  fetch(`/api/phone-upload/${link.token}`, { method: "DELETE" }).catch(() => {});
  if (added || entriesAdded) notify(`Added ${[added ? `${added} file${added === 1 ? "" : "s"}` : "", entriesAdded ? `${entriesAdded} journal entr${entriesAdded === 1 ? "y" : "ies"}` : ""].filter(Boolean).join(" and ")} from your phone.`, "info");
  if (reopen) openPhoneUpload();
};
