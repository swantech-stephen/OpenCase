// Function Module: Driver's license suspension (#988). The notice, reason, hearing request and outcome, length,
// reinstatement checklist, documents (exhibits) and drafts. Logic in license-suspension.js.
window.dlsEsc = function dlsEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a hearing request ("hearing"), a records request ("records") or a hardship license letter ("hardship") */
window.draftLicenseSuspensionDoc = function draftLicenseSuspensionDoc(which = "hearing") {
  const L = LicenseSuspension, name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "hearing" ? ["License suspension: hearing request", L.hearingHtml(caseData, { name })]
    : which === "records" ? ["License suspension: records request", L.recordsHtml(caseData, { name })]
    : which === "hardship" ? ["Restricted license application", L.hardshipHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is hearing, records or hardship." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the DMV notice, court clearances, insurance proof and receipts as exhibits tagged license-suspension */
window.addLicenseSuspensionDocs = async function addLicenseSuspensionDocs(files) {
  const L = LicenseSuspension;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const reasonKind = L.read(caseData).reasonKind;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, L.TAG); ex.licenseSuspension = { reasonKind, at: new Date().toISOString() }; }
  L.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderLicenseSuspension = function renderLicenseSuspension(wrap) {
  const L = LicenseSuspension, e = dlsEsc, t = L.read(caseData), A = L.analysis(caseData);
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-dls="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const num = (k, l, ph = "") => `<label>${l} <input class="field-input" inputmode="numeric" data-dls="${k}" value="${t[k] || ""}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-dls="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map) => `<label>${l} <select class="field-input" data-dls="${k}">${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  const missing = L.suggestedSteps(t.reasonKind).filter(s => !t.steps.some(x => x.what === s));
  wrap.innerHTML = `
    <h4 class="dls-first">The notice</h4>
    <div class="dls-grid">${txt("state", "State")}${txt("licenseNo", "License number")}${sel("reasonKind", "Reason", L.REASONS)}${d("noticeOn", "Notice dated")}${d("effectiveOn", "Takes effect")}${num("lengthDays", "Length (days)", "90")}
      <label class="dls-wide">Their words <textarea class="field-input" rows="2" data-dls="reason" placeholder="Copy the reason from the notice">${e(t.reason)}</textarea></label></div>
    <h4>Hearing</h4>
    <div class="dls-grid">${num("hearingDays", "Days to ask (from the notice)", String(A.hearingDays))}${d("hearingAskedOn", "Hearing asked for")}${d("hearingOn", "Hearing date")}${sel("outcome", "Outcome", L.OUTCOMES)}</div>
    ${A.hearingBy ? `<p class="dls-total">Ask for the hearing by <strong>${e(A.hearingBy)}</strong>${t.hearingDays ? "" : " (common window; check your notice)"}</p>` : ""}
    ${A.endsOn ? `<p class="dls-total">Suspension period ends <strong>${e(A.endsOn)}</strong>; reinstating isn't automatic</p>` : ""}
    <h4>Driving for necessary reasons</h4>
    <div class="dls-grid"><label class="dls-wide">Why you need to drive <textarea class="field-input" rows="2" data-dls="need" placeholder="Work 7am to 3pm, 25 miles away, no bus route">${e(t.need)}</textarea></label></div>
    <h4>Reinstatement</h4>
    <div class="dls-grid"><label>Reinstatement fee ($) <input class="field-input" inputmode="decimal" data-dls="fee" value="${t.fee ? (t.fee / 100).toFixed(2) : ""}"></label>${sel("sr22", "SR-22 required?", L.YESNO)}</div>
    <ul class="dls-list">${t.steps.map(x => `<li><label class="dls-check"><input type="checkbox" data-dls-step="${e(x.id)}"${x.done ? " checked" : ""}> ${e(x.what)}</label><button type="button" class="btn btn-sm" data-dls-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></li>`).join("") || `<li class="dls-empty">No steps yet.</li>`}</ul>
    <div class="dls-add"><input class="field-input" id="dlsStep" placeholder="Pay the reinstatement fee" aria-label="Reinstatement step"><button type="button" class="btn btn-sm" data-dls-act="step">Add</button>${missing.length ? `<button type="button" class="btn btn-sm" data-dls-act="suggest">Add the usual steps</button>` : ""}</div>
    <div class="dls-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the DMV notice, court clearance letters, insurance proof and receipts."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="dls-files" aria-label="License suspension documents"></label></div>
    <div class="dls-actions"><button type="button" class="btn btn-primary" data-dls-doc="hearing">Draft: hearing request</button><button type="button" class="btn" data-dls-doc="records">Draft: ask for my records</button><button type="button" class="btn" data-dls-doc="hardship">Draft: restricted license</button></div>
    <div class="dls-links"><button type="button" class="btn-link" data-dls-open="fines">Court fines and fees</button><button type="button" class="btn-link" data-dls-open="ticket">Traffic ticket</button><button type="button" class="btn-link" data-dls-open="support">Child support change</button><button type="button" class="btn-link" data-dls-open="deadlines">Deadlines</button></div>
    <div class="dls-warn">${L.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openLicenseSuspension = async function openLicenseSuspension() {
  const L = LicenseSuspension, wrap = document.createElement("div");
  wrap.className = "license-suspension";
  const draw = () => renderLicenseSuspension(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".dls-files")) { const n = await addLicenseSuspensionDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.dlsStep) done(L.setStep(caseData, x.dataset.dlsStep, x.checked));
    else if (x.dataset.dls) done(L.set(caseData, { [x.dataset.dls]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.dlsAct === "step") done(L.addStep(caseData, { what: wrap.querySelector("#dlsStep").value }));
    else if (b.dataset.dlsAct === "suggest") { const t = L.read(caseData); L.suggestedSteps(t.reasonKind).filter(s => !t.steps.some(x => x.what === s)).forEach(what => L.addStep(caseData, { what })); done(); }
    else if (b.dataset.dlsDel) done(L.removeStep(caseData, b.dataset.dlsDel));
    else if (b.dataset.dlsDoc) { const r = draftLicenseSuspensionDoc(b.dataset.dlsDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.dlsOpen) { wrap.closest("dialog")?.close(); ({ fines: () => openCourtDebt?.(), ticket: () => openTrafficTicket?.(), support: () => openChildSupport?.(), deadlines: () => openDeadlines?.() })[b.dataset.dlsOpen]?.(); }
  });
  await openDialog({ title: "Driver's license suspended", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
