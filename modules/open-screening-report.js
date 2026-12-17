// Function Module: Screening report errors (#915). The denial, the screening company, each wrong item, the dispute
// dates and drafts. Logic in screening-report.js.
window.srpEsc = function srpEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the request for the free copy ("request"), the dispute ("dispute") or the note to the landlord or employer ("user") */
window.draftScreeningReportDoc = function draftScreeningReportDoc(which = "dispute") {
  const S = ScreeningReport;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "request" ? ["Request for my screening report", S.requestHtml(caseData, { name })]
    : which === "dispute" ? ["Dispute of the screening report", S.disputeHtml(caseData, { name })]
    : which === "user" ? ["Letter asking to reconsider: the report is disputed", S.userHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is request, dispute or user." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderScreeningReport = function renderScreeningReport(wrap) {
  const S = ScreeningReport, e = srpEsc, t = S.read(caseData), d = S.dates(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-srp="${k}" value="${e(t[k])}"></label>`;
  wrap.innerHTML = `
    <h4 class="srp-first">The denial</h4>
    <div class="srp-grid">
      <label>What it was for <select class="field-input" data-srp="purpose"><option value="">Choose</option>${Object.entries(S.PURPOSE).map(([o, l]) => `<option value="${o}"${t.purpose === o ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      ${inp("user", t.purpose === "job" ? "Employer" : "Landlord or company that ran it")}${inp("company", "Screening company")}${inp("companyAddress", "Company address")}
      ${inp("deniedOn", "Turned down on", "date")}${inp("noticeOn", "Denial notice received", "date")}
      ${t.purpose === "job" ? inp("preAdverseOn", "Got the report from the employer before the decision", "date") : ""}
      ${inp("reportRequestedOn", "Asked for my copy", "date")}${inp("reportReceivedOn", "Got my copy", "date")}
      ${inp("disputeSentOn", "Dispute sent", "date")}${inp("disputeReceivedOn", "Dispute received by the company", "date")}
      ${t.disputeSentOn || t.disputeReceivedOn ? `${inp("moreInfoOn", "Sent more information", "date")}${inp("resultsOn", "Results received", "date")}` : ""}</div>
    <div class="srp-info">${d.freeReportBy || d.investigateBy || d.limitBy ? `<ul class="srp-dates">${d.freeReportBy ? `<li>Ask for the free copy by <strong>${e(d.freeReportBy)}</strong></li>` : ""}${d.investigateBy ? `<li>Reinvestigation due <strong>${e(d.investigateBy)}</strong>${d.extended ? " (45 days)" : ""}${d.resultsBy ? `, results by <strong>${e(d.resultsBy)}</strong>` : ""}</li>` : ""}${d.limitBy ? `<li>Lawsuit time limit about <strong>${e(d.limitBy)}</strong></li>` : ""}</ul>` : ""}</div>
    <h4>What's wrong on the report</h4>
    ${t.items.length ? `<ol class="srp-items">${t.items.map(x => `<li><strong>${e(x.what)}</strong>${x.fix ? ` · should say: ${e(x.fix)}` : ""} <button type="button" class="btn btn-sm" data-srp-remove="${e(x.id)}" aria-label="Remove ${e(x.what)}">Remove</button><span class="srp-problem">${e(S.PROBLEM[x.problem])}</span></li>`).join("")}</ol>` : ""}
    <div class="srp-add srp-add-item">
      <input class="field-input" data-item="what" placeholder="The item as it appears on the report" aria-label="Wrong item">
      <select class="field-input" data-item="problem" aria-label="What's wrong with it">${Object.entries(S.PROBLEM).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select>
      <input class="field-input" data-item="fix" placeholder="What it should say" aria-label="What it should say">
      <button type="button" class="btn" data-srp-add-item>Add item</button></div>
    <h4>Contacts</h4>
    ${t.events.length ? `<ul class="srp-list">${t.events.map(x => `<li>${e(x.date)} · ${e(S.EVENT[x.kind])}${x.who ? ` · ${e(x.who)}` : ""}${x.said ? ` · ${e(x.said)}` : ""} <button type="button" class="btn btn-sm" data-srp-remove="${e(x.id)}" aria-label="Remove contact on ${e(x.date)}">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="srp-add srp-add-event">
      <input type="date" class="field-input" data-new="date" aria-label="Contact date">
      <select class="field-input" data-new="kind" aria-label="How">${Object.entries(S.EVENT).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select>
      <input class="field-input" data-new="who" placeholder="Who" aria-label="Who">
      <input class="field-input" data-new="said" placeholder="What was said" aria-label="What was said">
      <button type="button" class="btn" data-srp-add-event>Add contact</button></div>
    <div class="srp-actions">
      <button type="button" class="btn" data-srp-doc="request">Draft: ask for my report</button>
      <button type="button" class="btn btn-primary" data-srp-doc="dispute">Draft: dispute</button>
      <button type="button" class="btn" data-srp-doc="user">Draft: ask ${t.purpose === "job" ? "the employer" : "the landlord"} to reconsider</button></div>
    <div class="srp-links">
      <button type="button" class="btn-link" data-srp-open="credit">Credit report errors</button>
      <button type="button" class="btn-link" data-srp-open="identity">Identity theft</button>
      <button type="button" class="btn-link" data-srp-open="record">Record restriction</button></div>
    <div class="srp-warn">${S.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openScreeningReport = async function openScreeningReport() {
  const S = ScreeningReport, wrap = document.createElement("div");
  wrap.className = "screening-report";
  const draw = () => renderScreeningReport(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    const fresh = document.createElement("div"); renderScreeningReport(fresh);
    ["srp-info", "srp-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  // Keep what's typed as it's typed, so a redraw from another field never drops it
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.dataset.srp && x.tagName === "INPUT" && x.type !== "date") S.set(caseData, { [x.dataset.srp]: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    // Dispute dates add fields, so they redraw everything; other typed fields only refresh the dates and warnings
    if (x.dataset.srp) done(S.set(caseData, { [x.dataset.srp]: x.value }), x.tagName !== "INPUT" || x.dataset.srp === "disputeSentOn" || x.dataset.srp === "disputeReceivedOn");
  });
  const fields = sel => { const f = {}; wrap.querySelectorAll(sel).forEach(i => { f[i.dataset.item || i.dataset.new] = i.value; }); return f; };
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("srpAddItem" in b.dataset) done(S.addItem(caseData, fields(".srp-add-item [data-item]")));
    else if ("srpAddEvent" in b.dataset) done(S.addEvent(caseData, fields(".srp-add-event [data-new]")));
    else if (b.dataset.srpRemove) done(S.remove(caseData, b.dataset.srpRemove));
    else if (b.dataset.srpDoc) { const r = draftScreeningReportDoc(b.dataset.srpDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.srpOpen) { wrap.closest("dialog")?.close(); ({ credit: () => openCreditDispute?.(), identity: () => openIdentityTheft?.(), record: () => openRecordRestriction?.() })[b.dataset.srpOpen]?.(); }
  });
  await openDialog({ title: "Screening report errors", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
