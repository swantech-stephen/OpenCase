// Function Module: docket watch (issue #218) — link the case to its docket, check it once a day while the case is
// open (or on demand), and put new filings and orders in Actions required and the clerk calendar with their
// response deadlines. Free RECAP documents can be added to the clerk filings.
window.docketStateOf = function docketStateOf() {
  const j = Jurisdictions.forCase(caseData);
  return j && j.kind === "state" ? j.id : "";
};

var docketChecking = false;
window.checkDocket = async function checkDocket({ quiet = false } = {}) {
  const watch = DocketWatch.watchOf(caseData);
  if (!watch.url || docketChecking) return null;
  if (watch.kind === "link") { if (!quiet) window.open(watch.url, "_blank", "noopener"); return null; }
  docketChecking = true;
  try {
    const res = await fetch(`/api/docket/check?url=${encodeURIComponent(watch.url)}`);
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
    const { added, first } = DocketWatch.merge(caseData, out.entries || [], { state: docketStateOf() });
    if (!Array.isArray(caseData.clerkCalendarEvents)) caseData.clerkCalendarEvents = [];
    added.forEach(e => caseData.clerkCalendarEvents.push(...DocketWatch.calendarEvents(e)));
    watch.error = "";
    saveCaseState();
    renderAll();
    if (first) notify(`Docket linked: ${out.entries.length} existing entr${out.entries.length === 1 ? "y" : "ies"} recorded. New ones will show in Actions required.`, "success");
    else if (added.length || !quiet) notify(added.length ? `${added.length} new docket entr${added.length === 1 ? "y" : "ies"}: see Actions required.` : "No new docket entries.", added.length ? "warning" : "info");
    return added;
  } catch (err) {
    watch.error = err.message;
    watch.lastChecked = watch.lastChecked || "";
    saveCaseState();
    if (!quiet) notify(`Couldn't check the docket: ${err.message}`, "error");
    return null;
  } finally { docketChecking = false; }
};

/** Checks the docket when the case opens, at most once a day */
window.autoCheckDocket = function autoCheckDocket() {
  if (caseData && DocketWatch.due(caseData) && !window.isSharedReadOnly) checkDocket({ quiet: true });
};

window.reviewDocketEntry = function reviewDocketEntry(key) {
  const keys = key ? [key] : DocketWatch.unreviewed(caseData).map(e => e.key);
  DocketWatch.watchOf(caseData).entries.forEach(e => { if (keys.includes(e.key)) e.reviewed = true; });
  saveCaseState();
  renderActionItems();
};

window.addDocketDocument = async function addDocketDocument(key, index = 0) {
  const entry = DocketWatch.watchOf(caseData).entries.find(e => e.key === key);
  const doc = entry?.documents?.[index];
  if (!doc) return;
  notify(`Downloading ${doc.name}…`, "info");
  try {
    const res = await fetch(`/api/docket/document?url=${encodeURIComponent(doc.url)}`);
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
    const name = `Docket ${entry.number || entry.date} - ${doc.name}`.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 120) + ".pdf";
    await handleFiles([new File([await res.blob()], name, { type: "application/pdf" })], "clerk");
    doc.added = true;
    saveCaseState();
    renderActionItems();
  } catch (err) {
    notify(`Couldn't add the document: ${err.message}`, "error");
  }
};

/** The Actions required card: new docket entries, or a reminder to look at a docket that has no feed */
window.docketActionsHtml = function docketActionsHtml() {
  const watch = caseData?.docketWatch;
  if (!watch || !watch.url) return "";
  if (watch.kind === "link") {
    const last = watch.lastChecked ? Date.parse(watch.lastChecked) : 0;
    if (Date.now() - last < 7 * 24 * 60 * 60 * 1000) return "";
    return `<div class="action-item-card action-group docket-actions"><strong>Check the docket</strong>
      <p class="action-note">This court has no feed SuperSuit can read, so look at the docket for new filings and orders${watch.lastChecked ? `: last checked ${esc(watch.lastChecked.slice(0, 10))}` : ""}.</p>
      <div class="action-group-footer"><a class="btn" href="${esc(watch.url)}" target="_blank" rel="noopener">Open the docket</a> <button type="button" class="btn" onclick="markDocketLooked()">I checked it</button></div></div>`;
  }
  const list = DocketWatch.unreviewed(caseData);
  if (!list.length) return watch.error ? `<p class="notice-warning">Docket watch: ${esc(watch.error)} <button type="button" class="btn-action" onclick="checkDocket()">Try again</button></p>` : "";
  const sectionId = "action:docket";
  const open = collapseIsOpen(sectionId, true);
  return `
    <div class="action-item-card action-group docket-actions" data-action-kind="docket">
      <div class="action-group-summary">
        ${collapseButtonHtml(sectionId, open, `<strong>${list.length} new docket entr${list.length === 1 ? "y" : "ies"}</strong>`)}
        <span class="action-badges">${list.some(e => e.deadline) ? `<span class="badge badge-warning">Response deadline</span>` : ""}</span>
      </div>
      <div ${collapseBodyAttrs(sectionId, open)}>
        <ul class="action-list">
          ${list.map(e => `
            <li class="action-row" data-docket="${esc(e.key)}">
              <div class="action-row-main">
                <strong>${e.number ? `No. ${esc(e.number)} · ` : ""}${esc(actionDueDate(e.date))}${e.kind !== "other" ? ` · ${esc(e.kind)}` : ""}</strong>
                ${e.deadline ? `<span class="action-due is-soon" title="${esc(e.deadline.reason)}">Response due ${esc(actionDueDate(e.deadline.date))}</span>` : ""}
                <div class="action-row-text">${esc(e.text)}</div>
                ${e.deadline ? `<div class="muted">${esc(e.deadline.reason)}</div>` : ""}
              </div>
              ${(e.documents || []).map((d, i) => d.added ? `<span class="muted">Added to clerk filings</span>` : `<button type="button" class="btn-action" onclick="addDocketDocument('${esc(e.key)}', ${i})">Add PDF to clerk filings</button>`).join("")}
              ${e.url ? `<a class="btn-action" href="${esc(e.url)}" target="_blank" rel="noopener">Open</a>` : ""}
              <button type="button" class="btn-action" onclick="reviewDocketEntry('${esc(e.key)}')">Reviewed</button>
            </li>`).join("")}
        </ul>
      </div>
      ${list.length > 1 ? `<div class="action-group-footer"><button type="button" class="btn" onclick="reviewDocketEntry()">Mark all ${list.length} reviewed</button></div>` : ""}
    </div>`;
};

window.markDocketLooked = function markDocketLooked() {
  DocketWatch.watchOf(caseData).lastChecked = new Date().toISOString();
  saveCaseState();
  renderActionItems();
};

window.openDocketWatch = async function openDocketWatch() {
  const watch = DocketWatch.watchOf(caseData);
  const state = docketStateOf();
  const wrap = document.createElement("div");
  wrap.className = "docket-dialog";
  const draw = () => {
    const recent = watch.entries.slice(0, 8);
    wrap.innerHTML = `
      <p class="muted">Paste the case's docket address: a CourtListener docket (federal courts, and the state courts it covers), or a court's RSS feed. SuperSuit checks it once a day while the case is open. For a court without a feed, paste its docket page and you'll get a weekly reminder to look.</p>
      <label class="field-label" for="docketUrl">Docket address</label>
      <input class="field-input" id="docketUrl" value="${esc(watch.url)}" placeholder="https://www.courtlistener.com/docket/…">
      <label class="field-label" for="docketMotionDays">Days to respond to a motion</label>
      <input class="field-input docket-days" id="docketMotionDays" type="number" min="1" max="120" value="${esc(watch.motionDays || "")}" placeholder="${DocketWatch.MOTION_DAYS[state] || DocketWatch.DEFAULT_MOTION_DAYS}">
      <p class="muted docket-hint">${DocketWatch.MOTION_DAYS[state] ? `Georgia: 30 days under Uniform Superior Court Rule 6.2 unless you change it.` : `Set by your court's local rules: check them. A "due by" date written in a docket entry always wins.`}</p>
      ${watch.url ? `<p class="muted">${watch.kind === "link" ? "No feed: weekly reminder to check." : watch.lastChecked ? `Last checked ${esc(new Date(watch.lastChecked).toLocaleString())}.` : "Not checked yet."}${watch.error ? ` <span class="records-error">${esc(watch.error)}</span>` : ""}</p>` : ""}
      ${recent.length ? `<h3 class="people-heading">Latest entries</h3><ul class="docket-recent">${recent.map(e => `<li><strong>${e.number ? `${esc(e.number)} · ` : ""}${esc(e.date)}</strong> ${esc(e.text)}${e.deadline ? ` <span class="muted">(response due ${esc(e.deadline.date)})</span>` : ""}</li>`).join("")}</ul>` : ""}`;
  };
  draw();
  const choice = await openDialog({ title: "Docket watch", content: wrap, actions: [
    ...(watch.url ? [{ label: "Stop watching", value: "stop" }] : []),
    { label: "Cancel", value: "cancel" }, { label: watch.url ? "Save and check now" : "Link and check", value: "save", variant: "primary" }] });
  if (choice === "stop") { caseData.docketWatch = { url: "", kind: "", entries: [] }; saveCaseState(); renderAll(); notify("Stopped watching the docket.", "info"); return; }
  if (choice !== "save") return;
  const url = wrap.querySelector("#docketUrl").value.trim();
  const days = Number(wrap.querySelector("#docketMotionDays").value);
  const src = DocketWatch.parseSource(url);
  if (src.error) { notify(src.error, "error"); return; }
  if (src.url !== watch.url) { watch.entries = []; watch.lastChecked = ""; }
  Object.assign(watch, { url: src.url, kind: src.kind, motionDays: days > 0 ? days : "" });
  saveCaseState();
  if (src.kind === "link") { watch.lastChecked = new Date().toISOString(); saveCaseState(); renderAll(); notify("Saved. You'll get a weekly reminder in Actions required to check this docket.", "success"); return; }
  await checkDocket();
};
