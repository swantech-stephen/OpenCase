// Function Module: Getting out of a timeshare (#968). The contract and fees, sales promises, requests to the resort,
// an exit company, documents (exhibits) and drafts. Logic in timeshare.js.
window.tmsEsc = function tmsEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a deed-back request ("deedback"), an attorney general complaint ("complaint") or an exit company refund letter ("exit") */
window.draftTimeshareDoc = function draftTimeshareDoc(which = "deedback") {
  const T = Timeshare, t = T.read(caseData), name = getDocumentContext?.().activeParty?.name || "", where = t.resort || "timeshare";
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  const [title, html] = which === "deedback" ? [`Deed-back request: ${where}`, T.deedbackHtml(caseData, { name })]
    : which === "complaint" ? [`Attorney general complaint: ${where}`, T.complaintHtml(caseData, { name, label })]
    : which === "exit" ? [`Refund demand: ${t.exitCompany || "exit company"}`, T.exitDisputeHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is deedback, complaint or exit." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the contract, brochures, fee notices, or proof of a promise as exhibits tagged timeshare */
window.addTimeshareDocs = async function addTimeshareDocs(files, promiseId = "") {
  const T = Timeshare;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, T.TAG); ex.timeshare = { promise: promiseId || "", at: new Date().toISOString() }; }
  T.attachDocs(caseData, added.map(e => journalExhibitUid(e)), promiseId);
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderTimeshare = function renderTimeshare(wrap) {
  const T = Timeshare, e = tmsEsc, t = T.read(caseData), A = T.analysis(caseData);
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const lab = u => e(journalExhibitLabel?.(u) || "(removed)");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-tms="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-tms="${k}" value="${$(t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-tms="${k}" value="${e(t[k])}"></label>`;
  const chk = (k, l, on) => `<label class="tms-check"><input type="checkbox" data-tms="${k}"${on ? " checked" : ""}> ${l}</label>`;
  wrap.innerHTML = `
    ${A.recent ? `<p class="tms-flag">Signed ${A.age} day${A.age === 1 ? "" : "s"} ago: you may still be able to cancel. <button type="button" class="btn-link" data-tms-open="coolingoff">Cancel in the cooling-off period</button></p>` : ""}
    <h4 class="tms-first">The contract</h4>
    <div class="tms-grid">${txt("resort", "Resort or developer")}${txt("contractNo", "Contract number")}${d("signedOn", "Signed on")}${txt("state", "State", "FL")}
      ${amt("price", "Price ($)")}${amt("yearlyFees", "Yearly fees ($)")}${amt("loanBalance", "Loan balance ($)")}
      ${chk("financed", "Financed through the resort", t.financed)}${chk("feesCurrent", "Fees are paid up", t.feesCurrent)}</div>
    ${A.tenYearFees ? `<p class="tms-note">At today's fees, ten more years costs at least <strong>${e(T.money(A.tenYearFees))}</strong>.</p>` : ""}
    <h4>What you were told at the sales presentation</h4>
    <ul class="tms-list">${t.promises.map(x => `<li><span><strong>${e(x.said)}</strong>${x.by ? ` · ${e(x.by)}` : ""}${x.proof.length ? ` · ${x.proof.map(lab).join(", ")}` : ""}</span>
      <span class="tms-row-actions"><label class="btn btn-sm">Add proof<input type="file" multiple hidden class="tms-files" data-promise="${e(x.id)}" aria-label="Proof for ${e(x.id)}"></label><button type="button" class="btn btn-sm" data-tms-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></span></li>`).join("") || `<li class="tms-empty">None yet.</li>`}</ul>
    <div class="tms-add"><input class="field-input" id="tmsSaid" placeholder="You can rent it out and it pays for itself" aria-label="What was said"><input class="field-input" id="tmsBy" placeholder="Salesperson's name" aria-label="Who said it"><button type="button" class="btn btn-sm" data-tms-act="promise">Add</button></div>
    <h4>Requests to the resort</h4>
    <ul class="tms-list">${t.requests.map(r => `<li><span><strong>${e(T.REQUESTS[r.what])}</strong> · sent ${e(r.sentOn)}${r.answer ? ` · answer ${e(r.answeredOn)}: ${e(r.answer)}` : ""}</span>${r.answer ? "" : `<span class="tms-row-actions"><input class="field-input" data-tms-answer="${e(r.id)}" placeholder="Their answer" aria-label="Answer to ${e(r.id)}"></span>`}</li>`).join("") || `<li class="tms-empty">None yet.</li>`}</ul>
    <div class="tms-add"><select class="field-input" id="tmsWhat" aria-label="Request">${Object.entries(T.REQUESTS).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select><input type="date" class="field-input" id="tmsSent" aria-label="Sent on"><button type="button" class="btn btn-sm" data-tms-act="request">Log request</button></div>
    <h4>Exit company</h4>
    <div class="tms-grid">${txt("exitCompany", "Company you paid")}${amt("exitPaid", "Paid ($)")}${d("exitPaidOn", "Paid on")}${chk("exitByCard", "Paid by card", t.exitByCard)}</div>
    <div class="tms-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(lab).join(", ")}</strong>` : "Add the contract, disclosures, brochures and fee notices."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="tms-files" aria-label="Timeshare documents"></label></div>
    <div class="tms-actions"><button type="button" class="btn btn-primary" data-tms-doc="deedback">Draft: deed-back request</button><button type="button" class="btn" data-tms-doc="complaint">Draft: attorney general complaint</button>${t.exitCompany || t.exitPaid ? `<button type="button" class="btn" data-tms-doc="exit">Draft: refund demand to the exit company</button>` : ""}</div>
    <div class="tms-links"><button type="button" class="btn-link" data-tms-open="coolingoff">Cooling-off cancellation</button><button type="button" class="btn-link" data-tms-open="collectors">Debt collectors</button><button type="button" class="btn-link" data-tms-open="credit">Credit report dispute</button><button type="button" class="btn-link" data-tms-open="deadlines">Deadlines</button></div>
    <div class="tms-warn">${T.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openTimeshare = async function openTimeshare() {
  const T = Timeshare, wrap = document.createElement("div");
  wrap.className = "timeshare";
  const draw = () => renderTimeshare(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".tms-files")) { const n = await addTimeshareDocs(x.files, x.dataset.promise || ""); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.tmsAnswer) return done(T.updateRequest(caseData, x.dataset.tmsAnswer, { answer: x.value }));
    if (x.dataset.tms) done(T.set(caseData, { [x.dataset.tms]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.tmsAct === "promise") done(T.addPromise(caseData, { said: wrap.querySelector("#tmsSaid").value, by: wrap.querySelector("#tmsBy").value }));
    else if (b.dataset.tmsAct === "request") done(T.addRequest(caseData, { what: wrap.querySelector("#tmsWhat").value, sentOn: wrap.querySelector("#tmsSent").value }));
    else if (b.dataset.tmsDel) done(T.removePromise(caseData, b.dataset.tmsDel));
    else if (b.dataset.tmsDoc) { const r = draftTimeshareDoc(b.dataset.tmsDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.tmsOpen) { wrap.closest("dialog")?.close(); ({ coolingoff: () => openCoolingOff?.(), collectors: () => openDebtCollectors?.(), credit: () => openCreditDispute?.(), deadlines: () => openDeadlines?.() })[b.dataset.tmsOpen]?.(); }
  });
  await openDialog({ title: "Getting out of a timeshare", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
