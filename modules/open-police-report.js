// Function Module: Police report (#971). The report, what's wrong or missing with proof (exhibits), requests to the
// agency and drafts. Logic in police-report.js.
window.plrEsc = function plrEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a copy request ("copy"), a supplemental statement ("supplement") or a correction request ("correction") */
window.draftPoliceReportDoc = function draftPoliceReportDoc(which = "copy") {
  const P = PoliceReport, t = P.read(caseData), name = getDocumentContext?.().activeParty?.name || "", no = t.reportNo || "police report";
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  const [title, html] = which === "copy" ? [`Police report copy request: ${no}`, P.copyHtml(caseData, { name })]
    : which === "supplement" ? [`Supplemental statement: ${no}`, P.supplementHtml(caseData, { name, label })]
    : which === "correction" ? [`Police report correction request: ${no}`, P.correctionHtml(caseData, { name, label })] : [];
  if (!title) return { error: "Document is copy, supplement or correction." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files proof for an error (an ID, insurance card, photo) as exhibits tagged police-report */
window.addPoliceReportProof = async function addPoliceReportProof(files, errorId) {
  const P = PoliceReport;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const no = P.read(caseData).reportNo;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, P.TAG); ex.policeReport = { reportNo: no, error: errorId || "", at: new Date().toISOString() }; }
  if (errorId) P.attachProof(caseData, added.map(e => journalExhibitUid(e)), errorId);
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderPoliceReport = function renderPoliceReport(wrap) {
  const P = PoliceReport, e = plrEsc, t = P.read(caseData);
  const lab = u => e(journalExhibitLabel?.(u) || "(removed)");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-plr="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-plr="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map) => `<label>${l} <select class="field-input" data-plr="${k}">${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="plr-first">The report</h4>
    <div class="plr-grid">${txt("agency", "Agency")}${txt("reportNo", "Report number")}${d("incidentOn", "Incident date")}${d("reportedOn", "Reported on")}${txt("officer", "Officer")}${txt("badge", "Badge number")}
      ${sel("kind", "Type", P.KINDS)}${sel("myRole", "You are the", P.ROLES)}${txt("state", "State", "NY")}${d("gotCopyOn", "Got a copy on")}</div>
    <h4>What's wrong or missing</h4>
    <ul class="plr-list">${t.errors.map(x => `<li><span><strong>${e(P.ERRORS[x.kind])}</strong>${x.says ? ` · says “${e(x.says)}”` : ""} · should say “${e(x.should)}”${x.proof.length ? ` · ${x.proof.map(lab).join(", ")}` : ""}</span>
      <span class="plr-row-actions"><label class="btn btn-sm">Add proof<input type="file" multiple hidden class="plr-files" data-error="${e(x.id)}" aria-label="Proof for ${e(x.id)}"></label><button type="button" class="btn btn-sm" data-plr-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></span></li>`).join("") || `<li class="plr-empty">Nothing added yet.</li>`}</ul>
    <div class="plr-add"><select class="field-input" id="plrKind" aria-label="What's wrong">${Object.entries(P.ERRORS).map(([k, v]) => `<option value="${k}"${k === "fact" ? " selected" : ""}>${e(v)}</option>`).join("")}</select><input class="field-input" id="plrSays" placeholder="The report says" aria-label="The report says"><input class="field-input" id="plrShould" placeholder="It should say" aria-label="It should say"><button type="button" class="btn btn-sm" data-plr-act="error">Add</button></div>
    <h4>Requests to the agency</h4>
    <ul class="plr-list">${t.requests.map(r => `<li><span><strong>${e(P.REQUESTS[r.what])}</strong> · sent ${e(r.sentOn)}${r.fee ? ` · fee ${e(P.money(r.fee))}` : ""}${r.answer ? ` · answer ${e(r.answeredOn)}: ${e(r.answer)}` : ""}</span>${r.answer ? "" : `<span class="plr-row-actions"><input class="field-input" data-plr-answer="${e(r.id)}" placeholder="Their answer" aria-label="Answer to ${e(r.id)}"></span>`}</li>`).join("") || `<li class="plr-empty">None yet.</li>`}</ul>
    <div class="plr-add"><select class="field-input" id="plrWhat" aria-label="Request">${Object.entries(P.REQUESTS).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select><input type="date" class="field-input" id="plrSent" aria-label="Sent on"><input class="field-input" id="plrFee" inputmode="decimal" placeholder="Fee ($)" aria-label="Fee"><button type="button" class="btn btn-sm" data-plr-act="request">Log request</button></div>
    <div class="plr-actions"><button type="button" class="btn btn-primary" data-plr-doc="copy">Draft: ask for a copy</button><button type="button" class="btn" data-plr-doc="supplement">Draft: supplemental statement</button>${t.errors.length ? `<button type="button" class="btn" data-plr-doc="correction">Draft: correction request</button>` : ""}</div>
    <div class="plr-links"><button type="button" class="btn-link" data-plr-open="records">Public records requests (body camera, 911)</button><button type="button" class="btn-link" data-plr-open="journal">Incident journal</button><button type="button" class="btn-link" data-plr-open="crash">Car accident</button><button type="button" class="btn-link" data-plr-open="deadlines">Deadlines</button></div>
    <div class="plr-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openPoliceReport = async function openPoliceReport() {
  const P = PoliceReport, wrap = document.createElement("div");
  wrap.className = "police-report";
  const draw = () => renderPoliceReport(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".plr-files")) { const n = await addPoliceReportProof(x.files, x.dataset.error); notify(`Added ${n} file${n === 1 ? "" : "s"} as proof.`, "info"); draw(); return; }
    if (x.dataset.plrAnswer) return done(P.updateRequest(caseData, x.dataset.plrAnswer, { answer: x.value }));
    if (x.dataset.plr) done(P.set(caseData, { [x.dataset.plr]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = id => wrap.querySelector(id).value;
    if (b.dataset.plrAct === "error") done(P.addError(caseData, { kind: v("#plrKind"), says: v("#plrSays"), should: v("#plrShould") }));
    else if (b.dataset.plrAct === "request") done(P.addRequest(caseData, { what: v("#plrWhat"), sentOn: v("#plrSent"), fee: v("#plrFee") }));
    else if (b.dataset.plrDel) done(P.removeError(caseData, b.dataset.plrDel));
    else if (b.dataset.plrDoc) { const r = draftPoliceReportDoc(b.dataset.plrDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.plrOpen) { wrap.closest("dialog")?.close(); ({ records: () => openRecordsRequests?.(), journal: () => openIncidentJournal?.(), crash: () => openCarAccident?.(), deadlines: () => openDeadlines?.() })[b.dataset.plrOpen]?.(); }
  });
  await openDialog({ title: "Police report", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
