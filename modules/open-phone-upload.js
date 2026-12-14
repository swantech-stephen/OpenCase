// Function Module: openPhoneUpload — the toolbar's Phone upload button (issue #204). Opens a 30-minute upload link
// on the server, shows it as a QR code to scan with the phone's camera, and while the dialog is open adds each
// file the phone sends as evidence (handleFiles, like a file dropped on the page). Closing the dialog ends the link.
const QR_LIB_URL = "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js";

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
    ? "Your phone can't reach OpenCase yet: the server only accepts connections from this computer. Restart it with HOST=0.0.0.0 (or set PUBLIC_URL), and make sure your phone is on the same Wi-Fi."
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
    <p class="phone-qr-status" aria-live="polite">Waiting for your phone…</p>
    <small class="field-hint">The link lasts 30 minutes and ends when you close this window.</small>`;
  const status = box.querySelector(".phone-qr-status");
  let next = 0, added = 0, busy = false, done = false;
  const poll = async () => {
    if (busy || done) return;
    busy = true;
    try {
      const res = await fetch(`/api/phone-upload/${link.token}?after=${next}`);
      if (!res.ok) { status.textContent = "The link has ended. Close this window and open a new one."; done = true; return; }
      const { files } = await res.json();
      for (const f of files) {
        if (done) break;
        status.textContent = `Adding ${f.name}…`;
        const blob = await (await fetch(`/api/phone-upload/${link.token}/files/${f.index}`)).blob();
        await handleFiles([new File([blob], f.name, { type: f.type })], "exhibits");
        next = f.index + 1;
        added++;
      }
      if (added) status.textContent = `Added ${added} file${added === 1 ? "" : "s"} as evidence. Send more, or close this window.`;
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
  if (added) notify(`Added ${added} file${added === 1 ? "" : "s"} from your phone.`, "info");
};
