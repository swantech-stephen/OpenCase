// Function Module: Watch web pages (issue #363). Evidence → Watch web pages lists the pages being watched; each is
// checked on its schedule while SuperSuit is open (and on demand). A version is kept only when the page's text
// changed, with the HTML kept as an original (SHA-256), what changed shown side by side, and a note when the page
// is taken down. Any version becomes an exhibit on demand, and Capture now makes a full web capture (#210).

const pwEsc = v => String(v == null ? "" : v).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
const pwWhen = at => (at ? `${String(at).replace("T", " ").slice(0, 16)} UTC` : "never");
const pwHost = url => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return "page"; } };
var pageWatchBox = null;      // the open window's content, redrawn after each check
var pageWatchBusy = new Set(); // ids being checked
var pageWatchTimer = null;

/** One check of a watched page; returns what happened ({ first, changed, gone, back, failed }) */
window.checkPageWatch = async function checkPageWatch(id, { quiet = false } = {}) {
  const w = PageWatch.watchesOf(caseData).find(x => x.id === id);
  if (!w || pageWatchBusy.has(id) || window.isSharedReadOnly) return null;
  pageWatchBusy.add(id); renderPageWatchBox();
  let out;
  try {
    const res = await fetch("/api/watch/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: w.url }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
    out = PageWatch.record(w, body);
    if ((out.first || out.changed) && body.html) {
      const bytes = Uint8Array.from(atob(body.html), c => c.charCodeAt(0));
      const stored = await storeOriginal(new File([bytes], `${pwHost(w.url)} ${body.at.slice(0, 19).replace(/:/g, "-")}.html`, { type: body.contentType || "text/html" }));
      if (stored) w.versions[w.versions.length - 1].originalId = stored.id;
    }
  } catch (err) {
    out = PageWatch.record(w, { error: err.message });
    if (!quiet) notify(`Couldn't check ${w.url}: ${err.message}`, "error");
  } finally { pageWatchBusy.delete(id); }
  saveCaseState();
  const name = w.label || pwHost(w.url);
  if (out.changed) notify(`${name} changed. The new version is kept; see Evidence → Watch web pages.`, "warning");
  else if (out.gone && !out.still) notify(`${name} is gone (HTTP ${w.gone.status}). Its last copy is kept.`, "warning");
  else if (out.back) notify(`${name} is back online.`, "info");
  else if (!quiet && !out.failed) notify(out.first ? `${name}: first version recorded.` : `${name} hasn't changed.`, "info");
  renderPageWatchBox();
  if (typeof renderAll === "function" && (out.changed || out.gone)) renderAll();
  return out;
};

/** Checks every watch whose time has come, one at a time */
window.checkDuePageWatches = async function checkDuePageWatches() {
  if (!caseData || window.isSharedReadOnly) return 0;
  const due = PageWatch.dueWatches(caseData);
  for (const w of due) await checkPageWatch(w.id, { quiet: true });
  return due.length;
};

/** Starts the schedule (every five minutes, the due watches are checked) and checks what's due now */
window.startPageWatch = function startPageWatch() {
  if (!pageWatchTimer) pageWatchTimer = setInterval(() => { checkDuePageWatches(); }, 5 * 60 * 1000);
  if (caseData && (caseData.pageWatches || []).length) checkDuePageWatches();
};

window.addPageWatch = async function addPageWatch(url, every = PageWatch.DEFAULT_EVERY, label = "") {
  const out = PageWatch.add(caseData, { url, every, label });
  if (out.error) { notify(out.error, "error"); return null; }
  if (out.existing) { notify("That page is already watched.", "info"); return out.watch; }
  saveCaseState();
  renderPageWatchBox();
  await checkPageWatch(out.watch.id);
  return out.watch;
};

window.removePageWatch = async function removePageWatch(id) {
  const w = PageWatch.watchesOf(caseData).find(x => x.id === id);
  if (!w) return;
  const ok = await confirmDialog({ title: "Stop watching this page?", message: `${w.url}\n\nIts ${w.versions.length} kept version${w.versions.length === 1 ? "" : "s"} are removed from the list. Versions already added as exhibits stay.`, confirmLabel: "Stop watching", danger: true });
  if (!ok) return;
  PageWatch.remove(caseData, id);
  saveCaseState();
  renderPageWatchBox();
};

/** One kept version as an exhibit: the record of where and when, then the page's text; the HTML original linked */
window.addPageWatchVersion = async function addPageWatchVersion(id, i) {
  const w = PageWatch.watchesOf(caseData).find(x => x.id === id);
  const v = w && w.versions[i];
  if (!v) return null;
  const file = new File([PageWatch.versionPage(w, i)], `${pwHost(w.url)} as of ${DateInput.localDay(v.at)}.txt`, { type: "text/plain", lastModified: Date.parse(v.at) || Date.now() });
  const before = CaseDocs.exhibits(caseData).length;
  await processTextOrDocxFile(file, "exhibits");
  const ex = CaseDocs.exhibits(caseData)[before];
  if (!ex) return null;
  ex.pageWatch = { url: w.url, finalUrl: v.finalUrl, at: v.at, seen: v.seen, sha256: v.sha256, ip: v.ip, status: v.status, htmlOriginalId: v.originalId || "", version: i + 1 };
  if (!ex.userDescription) ex.userDescription = `Web page ${v.finalUrl || w.url}${v.title ? ` ("${v.title}")` : ""} as it read on ${DateInput.localDay(v.at).slice(0, 10)} (page watch version ${i + 1}).`;
  v.exhibit = ex.id;
  saveCaseState();
  renderAll();
  renderPageWatchBox();
  notify(`Added as ${ex.id}.`, "success");
  return ex;
};

function pwChangesHtml(w, i) {
  let result;
  try { result = PageWatch.changes(w, i - 1, i); } catch (err) { return `<p class="muted">${pwEsc(err.message)}</p>`; }
  if (!result) return "";
  const rows = result.hunks.filter(h => h.type !== "same").slice(0, 60).map(h => `
    <div class="dc-row dc-${h.type}">
      <div>${h.a.words ? `${h.before ? `<span class="dc-context">…${pwEsc(h.before)}</span> ` : ""}<del>${pwEsc(h.a.text)}</del>${h.after ? ` <span class="dc-context">${pwEsc(h.after)}…</span>` : ""}` : `<span class="dc-note">(not there before)</span>`}</div>
      <div>${h.b.words ? `${h.beforeB ? `<span class="dc-context">…${pwEsc(h.beforeB)}</span> ` : ""}<ins>${pwEsc(h.b.text)}</ins>${h.afterB ? ` <span class="dc-context">${pwEsc(h.afterB)}…</span>` : ""}` : `<span class="dc-note">(taken out)</span>`}</div>
    </div>`).join("");
  return `<div class="page-watch-diff"><div class="dc-row dc-head"><div>${pwEsc(pwWhen(w.versions[i - 1].at))}</div><div>${pwEsc(pwWhen(w.versions[i].at))}</div></div>${rows || `<p class="muted">Only spacing or punctuation changed.</p>`}</div>`;
}

function pwWatchHtml(w) {
  const busy = pageWatchBusy.has(w.id);
  const status = w.gone ? `<span class="page-watch-badge is-gone">Gone since ${pwEsc(pwWhen(w.gone.at))} (HTTP ${w.gone.status})</span>`
    : w.error ? `<span class="page-watch-badge is-error">Last check failed: ${pwEsc(w.error)}</span>`
    : w.unseen ? `<span class="page-watch-badge is-changed">Changed</span>` : "";
  const versions = w.versions.map((v, i) => `
    <li class="page-watch-version">
      <div><strong>Version ${i + 1}</strong> · ${pwEsc(pwWhen(v.at))}${v.seen && v.seen !== v.at ? ` · same until ${pwEsc(pwWhen(v.seen))}` : ""} · HTTP ${pwEsc(v.status)}
        <span class="muted" title="SHA-256 of the page as the site sent it">· ${pwEsc((v.sha256 || "").slice(0, 12))}${v.sha256 ? "…" : ""}</span></div>
      <div class="page-watch-actions">
        ${i ? `<details><summary>What changed</summary>${pwChangesHtml(w, i)}</details>` : ""}
        <details><summary>Read it</summary><pre class="page-watch-text">${pwEsc(v.text.slice(0, 6000))}${v.text.length > 6000 ? "…" : ""}</pre></details>
        ${v.originalId ? `<a class="btn btn-sm" href="${ORIGINALS_URL}/${encodeURIComponent(v.originalId)}" download>HTML</a>` : ""}
        ${v.exhibit ? `<span class="muted">Added as ${pwEsc(v.exhibit)}</span>` : `<button type="button" class="btn btn-sm" onclick="addPageWatchVersion('${pwEsc(w.id)}', ${i})">Add as exhibit</button>`}
      </div>
    </li>`).reverse().join("");
  return `<div class="page-watch-item" data-watch="${pwEsc(w.id)}">
    <div class="page-watch-head"><a href="${pwEsc(w.url)}" target="_blank" rel="noopener noreferrer"><strong>${pwEsc(w.label || w.url)}</strong></a> ${status}</div>
    <div class="muted">${pwEsc(PageWatch.everyText(w.every))} · last checked ${pwEsc(pwWhen(w.lastChecked))} · ${w.versions.length} version${w.versions.length === 1 ? "" : "s"} kept</div>
    <div class="page-watch-actions">
      <button type="button" class="btn btn-sm" ${busy ? "disabled" : ""} onclick="checkPageWatch('${pwEsc(w.id)}')">${busy ? "Checking…" : "Check now"}</button>
      <button type="button" class="btn btn-sm" data-needs-internet onclick="captureWebPage('${pwEsc(w.url)}')" title="A full web capture: screenshot, PDF, HTML and WARC, added as an exhibit">Capture now</button>
      <button type="button" class="btn btn-sm" onclick="removePageWatch('${pwEsc(w.id)}')">Stop watching</button>
    </div>
    ${w.versions.length ? `<details ${w.unseen ? "open" : ""}><summary>Versions</summary><ol class="page-watch-versions" reversed>${versions}</ol></details>` : ""}
  </div>`;
}

window.renderPageWatchBox = function renderPageWatchBox() {
  const box = pageWatchBox;
  if (!box || !box.isConnected) return;
  const list = PageWatch.watchesOf(caseData);
  box.querySelector(".page-watch-list").innerHTML = list.length ? list.map(pwWatchHtml).join("") : `<p class="muted">No pages watched yet.</p>`;
};

window.openPageWatch = async function openPageWatch() {
  const box = pageWatchBox = document.createElement("div");
  box.className = "page-watch";
  box.innerHTML = `
    <p class="muted">Posts and profiles get edited or deleted. SuperSuit checks each page here on its schedule while SuperSuit is open, and keeps a new version only when the page's text changed: the time, the address, the site's IP address and a SHA-256 of what it sent. If a page is taken down, its last copy stays here. Pages that need you to sign in can't be watched.</p>
    <form class="page-watch-add">
      <label>Web address <input type="url" name="url" placeholder="https://" required></label>
      <label>Name (optional) <input type="text" name="label" placeholder="Their Facebook post about the truck"></label>
      <label>Check <select name="every">${PageWatch.EVERY.map(h => `<option value="${h}" ${h === PageWatch.DEFAULT_EVERY ? "selected" : ""}>${pwEsc(PageWatch.everyText(h))}</option>`).join("")}</select></label>
      <button type="submit" class="btn btn-primary">Watch this page</button>
    </form>
    <div class="page-watch-list" aria-live="polite"></div>`;
  box.querySelector("form").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target;
    const w = await addPageWatch(f.url.value, Number(f.every.value), f.label.value);
    if (w) { f.url.value = ""; f.label.value = ""; }
  });
  renderPageWatchBox();
  PageWatch.watchesOf(caseData).forEach(w => { w.unseen = false; });
  await openDialog({ title: "Watch web pages", content: box, actions: [{ label: "Close", value: "close", variant: "primary" }] });
  pageWatchBox = null;
  saveCaseState();
};

/** The "Watched page" line on an exhibit made from a watched version */
window.pageWatchExhibitHtml = function pageWatchExhibitHtml(ex) {
  const p = ex && ex.pageWatch;
  if (!p) return "";
  return `<p class="exhibit-note page-watch-note">Watched page <a href="${pwEsc(p.finalUrl || p.url)}" target="_blank" rel="noopener noreferrer">${pwEsc(p.finalUrl || p.url)}</a> as of ${pwEsc(pwWhen(p.at))} · SHA-256 ${pwEsc((p.sha256 || "").slice(0, 16))}…${p.htmlOriginalId ? ` · <a href="${ORIGINALS_URL}/${encodeURIComponent(p.htmlOriginalId)}" download>HTML</a>` : ""}</p>`;
};
