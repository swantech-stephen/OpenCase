// Web page capture (issue #210): Evidence → Capture a web page. The server fetches the page and returns the
// screenshot, PDF, HTML, WARC and a record with every file's SHA-256; this adds them as one exhibit and keeps
// the capture record on it, so the hashes can be checked again later.

const captureB64File = (f) => new File([Uint8Array.from(atob(f.base64), c => c.charCodeAt(0))], f.name, { type: f.type });

window.openWebCapture = async function openWebCapture(prefill = "") {
  const box = document.createElement("div");
  box.className = "web-capture";
  box.innerHTML = `
    <p class="muted">The server fetches the page itself and records the time, the final address after redirects, the site's IP address and headers, with a SHA-256 for every file: a screenshot and PDF (when the server has a browser), the HTML, and a WARC web archive file.</p>
    <label class="web-capture-url">Web address <input type="url" placeholder="https://" value="${esc(prefill)}"></label>
    <label class="web-capture-archive"><input type="checkbox" checked> Also ask the Internet Archive to save a copy (an independent record)</label>
    <details class="web-capture-bookmarklet"><summary>Capture from your browser with one click</summary>
      <p class="muted">Drag this link to your bookmarks bar. On any public page, click it to open this dialog with that page's address. Pages that need you to sign in can't be fetched by the server: save those as a PDF from your browser and upload it.</p>
      <a class="btn" href="${esc(WebCapture.bookmarklet(location.origin))}" onclick="event.preventDefault(); notify('Drag this link to your bookmarks bar.', 'info')">Capture in SuperSuit</a>
    </details>`;
  const input = box.querySelector(".web-capture-url input");
  setTimeout(() => input.focus(), 50);
  const choice = await openDialog({ title: "Capture a web page", content: box, actions: [{ label: "Cancel", value: "cancel" }, { label: "Capture", value: "capture", variant: "primary" }] });
  if (choice !== "capture") return null;
  const checked = WebCapture.checkUrl(input.value);
  if (!checked.ok) { notify(checked.error, "error"); return null; }
  return captureWebPage(checked.url, { archive: box.querySelector(".web-capture-archive input").checked });
};

window.captureWebPage = async function captureWebPage(url, { archive = false } = {}) {
  notify(`Capturing ${url}…${archive ? " (the Internet Archive can take up to a minute)" : ""}`, "info");
  let out;
  try {
    const res = await fetch("/api/capture", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, archive }) });
    out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
  } catch (err) {
    notify(`Couldn't capture the page: ${err.message}`, "error");
    return null;
  }
  const files = out.files.map(captureB64File);
  const record = files.find(f => / record\.txt$/.test(f.name));
  const primary = files.find(f => f.type === "application/pdf") || files.find(f => f.type === "image/png") || record;
  const before = new Set(CaseDocs.exhibits(caseData));
  await handleFiles([primary], "exhibits");
  const ex = CaseDocs.exhibits(caseData).find(e => !before.has(e));
  if (!ex) { notify("The capture was fetched but couldn't be added as an exhibit.", "error"); return null; }

  const capture = { ...out.capture };
  const primaryOriginal = originalsOf(ex)[0] || null;
  capture.files = await Promise.all(capture.files.map(async meta => {
    if (meta.name === primary.name) return { ...meta, originalId: primaryOriginal?.id || "" };
    const stored = await storeOriginal(files.find(f => f.name === meta.name));
    return { ...meta, originalId: stored?.id || "" };
  }));
  ex.capture = capture;
  if (!ex.userDescription) ex.userDescription = `Web page ${capture.finalUrl}${capture.title ? ` ("${capture.title}")` : ""}, captured ${capture.at.replace("T", " ").slice(0, 19)} UTC.`;
  saveCaseState();
  renderAll();
  notify(`Captured as ${ex.id}.${capture.archiveError ? ` The Internet Archive didn't save a copy (${capture.archiveError}).` : ""}`, "success");
  return ex;
};

/** The bookmarklet opens SuperSuit at #capture=<address>: once the case has loaded, open the dialog with it */
window.openWebCaptureFromHash = function openWebCaptureFromHash() {
  const m = location.hash.match(/^#capture=(.+)$/);
  if (!m) return;
  history.replaceState(null, "", location.pathname + location.search);
  const wait = setInterval(() => {
    if (!caseStateLoaded) return;
    clearInterval(wait);
    openWebCapture(decodeURIComponent(m[1]));
  }, 200);
};

/** The "Captured" block on a captured exhibit's card */
window.webCaptureHtml = function webCaptureHtml(exIdx, ex) {
  const c = ex && ex.capture;
  if (!c) return "";
  const links = (c.files || []).filter(f => f.originalId).map(f => {
    const kind = f.manifest ? "Record" : (f.name.split(".").pop() || "").toUpperCase();
    return `<a href="${ORIGINALS_URL}/${encodeURIComponent(f.originalId)}" download title="${esc(f.name)} · SHA-256 ${esc(f.sha256)}">${esc(kind)}</a>`;
  }).join(" · ");
  return `<div class="web-capture-meta">
    <div><strong>Captured</strong> <a href="${esc(c.finalUrl)}" target="_blank" rel="noopener noreferrer">${esc(c.finalUrl)}</a></div>
    <div class="muted">${esc(c.at.replace("T", " ").slice(0, 19))} UTC · HTTP ${esc(c.status)} · server IP ${esc(c.ip || "unknown")}${c.redirects && c.redirects.length ? ` · ${c.redirects.length} redirect${c.redirects.length === 1 ? "" : "s"}` : ""}</div>
    <div>${links}${c.archiveUrl ? ` · <a href="${esc(c.archiveUrl)}" target="_blank" rel="noopener noreferrer">Internet Archive copy</a>` : ""}
      <button type="button" class="btn-action" onclick="verifyWebCapture(${exIdx})" title="Download each file again and check it still matches its SHA-256">${icon("check")} Verify</button></div>
  </div>`;
};

/** Re-check every file of a capture against the SHA-256 recorded when it was captured */
window.verifyWebCapture = async function verifyWebCapture(exIdx) {
  const ex = CaseDocs.exhibits(caseData)[exIdx];
  const files = ex?.capture?.files || [];
  const rows = await Promise.all(files.map(async f => {
    if (!f.originalId) return { f, ok: false, note: "not stored" };
    try {
      const res = await fetch(`${ORIGINALS_URL}/${encodeURIComponent(f.originalId)}`, { credentials: "same-origin" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const hash = await sha256Hex(await res.blob());
      return { f, ok: hash === f.sha256, note: hash === f.sha256 ? "matches" : `changed (now ${hash})` };
    } catch (err) { return { f, ok: false, note: `couldn't download (${err.message})` }; }
  }));
  const good = rows.every(r => r.ok);
  const box = document.createElement("div");
  box.className = "web-capture-verify";
  box.innerHTML = `<p><strong>${good ? "Every file matches the SHA-256 recorded when it was captured." : "Some files don't match."}</strong></p>
    <ul>${rows.map(r => `<li class="${r.ok ? "is-ok" : "is-bad"}">${r.ok ? "✓" : "✗"} ${esc(r.f.name)}<br><code>${esc(r.f.sha256)}</code> <span class="muted">${esc(r.note)}</span></li>`).join("")}</ul>`;
  await openDialog({ title: `Verify ${ex.id}`, content: box, actions: [{ label: "Close", value: "close", variant: "primary" }] });
  return good;
};
