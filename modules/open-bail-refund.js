// Function Module: Get bail money back (#981). The bail, who paid, the case outcome, collateral, requests,
// documents (exhibits) and drafts. Logic in bail-refund.js.
window.balEsc = function balEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a refund request to the clerk ("refund"), a collateral demand ("collateral") or an insurance complaint ("complaint") */
window.draftBailRefundDoc = function draftBailRefundDoc(which = "refund") {
  const B = BailRefund, t = B.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "refund" ? [`Bail refund request: ${t.caseNumber || t.defendant || "case"}`, B.refundHtml(caseData, { name })]
    : which === "collateral" ? [`Collateral demand: ${t.bondCompany || "bond company"}`, B.collateralHtml(caseData, { name })]
    : which === "complaint" ? [`Insurance department complaint: ${t.bondCompany || "bond company"}`, B.complaintHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is refund, collateral or complaint." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the bail receipt, bond paperwork and court orders as exhibits tagged bail-refund */
window.addBailRefundDocs = async function addBailRefundDocs(files) {
  const B = BailRefund;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const caseNumber = B.read(caseData).caseNumber;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, B.TAG); ex.bailRefund = { caseNumber, at: new Date().toISOString() }; }
  B.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderBailRefund = function renderBailRefund(wrap) {
  const B = BailRefund, e = balEsc, t = B.read(caseData), A = B.analysis(caseData), cash = t.kind === "cash";
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-bal="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-bal="${k}" value="${$(t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-bal="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map) => `<label>${l} <select class="field-input" data-bal="${k}">${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="bal-first">The bail</h4>
    <div class="bal-grid">${sel("kind", "Kind", B.KINDS)}${txt("defendant", "Defendant")}${txt("caseNumber", "Case number")}${txt("court", "Court")}${txt("state", "State", "TX")}
      ${amt("amount", "Bail amount ($)")}${txt("paidBy", "Paid by")}${d("paidOn", "Paid on")}${txt("receipt", "Receipt or bond number")}</div>
    <h4>How the case ended</h4>
    <div class="bal-grid">${sel("outcome", "Outcome", B.OUTCOMES)}${d("outcomeOn", "Date")}${d("exoneratedOn", "Bond exonerated on")}</div>
    ${cash ? `<h4>Refund</h4>
    <div class="bal-grid">${amt("deductions", "Deducted for fines or fees ($)")}${d("refundAskedOn", "Refund asked for")}${d("refundGotOn", "Refund received")}${amt("refundAmount", "Amount received ($)")}</div>
    ${A.expected ? `<p class="bal-total">Expected refund: <strong>${e(B.money(A.expected))}</strong>${A.refundFollowUp ? ` · follow up by ${e(A.refundFollowUp)}` : ""}</p>` : ""}`
    : `<h4>Bond company and collateral</h4>
    <div class="bal-grid">${txt("bondCompany", "Bond company")}${txt("agent", "Agent")}${amt("premium", "Premium paid ($)")}</div>
    <ul class="bal-list">${t.collateral.map(c => `<li><span><strong>${e(c.id)}</strong> · ${e(c.what)}${c.value ? ` · ${e(B.money(c.value))}` : ""}</span><span class="bal-row-actions"><label class="bal-check">Returned <input type="date" class="field-input" data-bal-c="${e(c.id)}" value="${e(c.returnedOn)}" aria-label="${e(c.id)} returned on"></label><button type="button" class="btn btn-sm" data-bal-del="${e(c.id)}" aria-label="Remove ${e(c.id)}">Remove</button></span></li>`).join("") || `<li class="bal-empty">No collateral listed.</li>`}</ul>
    <div class="bal-add"><input class="field-input" id="balWhat" placeholder="Title to 2015 Honda Civic" aria-label="Collateral"><input class="field-input" id="balValue" inputmode="decimal" placeholder="Value $" aria-label="Collateral value ($)"><button type="button" class="btn btn-sm" data-bal-act="collateral">Add</button></div>
    <div class="bal-grid">${d("collateralAskedOn", "Asked for it back on")}<label>Days to return <input class="field-input" inputmode="numeric" data-bal="responseDays" value="${t.responseDays}"></label>${d("complaintOn", "Insurance complaint filed")}</div>`}
    <div class="bal-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the bail receipt, bond paperwork and the order ending the case."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="bal-files" aria-label="Bail documents"></label></div>
    <div class="bal-actions">${cash ? `<button type="button" class="btn btn-primary" data-bal-doc="refund">Draft: ask the clerk for the refund</button>` : `<button type="button" class="btn btn-primary" data-bal-doc="collateral">Draft: ask for the collateral</button><button type="button" class="btn" data-bal-doc="complaint">Draft: insurance department complaint</button>`}</div>
    <div class="bal-links"><button type="button" class="btn-link" data-bal-open="unclaimed">Unclaimed property</button><button type="button" class="btn-link" data-bal-open="debt">Court fines and fees</button><button type="button" class="btn-link" data-bal-open="deadlines">Deadlines</button></div>
    <div class="bal-warn">${B.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openBailRefund = async function openBailRefund() {
  const B = BailRefund, wrap = document.createElement("div");
  wrap.className = "bail-refund";
  const draw = () => renderBailRefund(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".bal-files")) { const n = await addBailRefundDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.balC) done(B.updateCollateral(caseData, x.dataset.balC, { returnedOn: x.value }));
    else if (x.dataset.bal) done(B.set(caseData, { [x.dataset.bal]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.balAct === "collateral") done(B.addCollateral(caseData, { what: wrap.querySelector("#balWhat").value, value: wrap.querySelector("#balValue").value }));
    else if (b.dataset.balDel) done(B.removeCollateral(caseData, b.dataset.balDel));
    else if (b.dataset.balDoc) { const r = draftBailRefundDoc(b.dataset.balDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.balOpen) { wrap.closest("dialog")?.close(); ({ unclaimed: () => openUnclaimedProperty?.(), debt: () => openCourtDebt?.(), deadlines: () => openDeadlines?.() })[b.dataset.balOpen]?.(); }
  });
  await openDialog({ title: "Get bail money back", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
