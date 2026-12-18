// Function Module: Home warranty claim denied (#991). The contract, each claim with its decision and costs, the
// appeal, documents (exhibits) and drafts. Logic in home-warranty.js.
window.hwcEsc = function hwcEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts an appeal ("appeal"), a reimbursement demand ("reimburse") or a regulator complaint ("complaint") */
window.draftHomeWarrantyDoc = function draftHomeWarrantyDoc(which = "appeal") {
  const H = HomeWarranty, t = H.read(caseData), name = getDocumentContext?.().activeParty?.name || "", who = t.company || "home warranty company";
  const [title, html] = which === "appeal" ? [`Home warranty appeal: ${who}`, H.appealHtml(caseData, { name })]
    : which === "reimburse" ? [`Reimbursement demand: ${who}`, H.reimburseHtml(caseData, { name })]
    : which === "complaint" ? [`Regulator complaint: ${who}`, H.complaintHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is appeal, reimburse or complaint." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the contract, denial letters, technician reports, quotes and receipts as exhibits tagged home-warranty */
window.addHomeWarrantyDocs = async function addHomeWarrantyDocs(files) {
  const H = HomeWarranty;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const company = H.read(caseData).company;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, H.TAG); ex.homeWarranty = { company, at: new Date().toISOString() }; }
  H.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderHomeWarranty = function renderHomeWarranty(wrap) {
  const H = HomeWarranty, e = hwcEsc, t = H.read(caseData), A = H.analysis(caseData);
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-hwc="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-hwc="${k}" value="${$(t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-hwc="${k}" value="${e(t[k])}"></label>`;
  const opts = (map, v) => Object.entries(map).map(([k, x]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(x)}</option>`).join("");
  const row = x => `<li class="hwc-claim"><div class="hwc-claim-head"><strong>${e(x.id)} · ${e(x.item)}</strong>${x.filedOn ? ` <span>filed ${e(x.filedOn)}</span>` : ""}<button type="button" class="btn btn-sm" data-hwc-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div>
      <div class="hwc-grid"><label>Decision <select class="field-input" data-hwc-claim="${e(x.id)}" data-k="status">${opts(H.STATUS, x.status)}</select></label>
      <label>Their reason <select class="field-input" data-hwc-claim="${e(x.id)}" data-k="reason">${opts(H.REASONS, x.reason)}</select></label>
      <label>Service fee ($) <input class="field-input" inputmode="decimal" data-hwc-claim="${e(x.id)}" data-k="fee" value="${$(x.fee)}"></label>
      <label>Repair cost ($) <input class="field-input" inputmode="decimal" data-hwc-claim="${e(x.id)}" data-k="cost" value="${$(x.cost)}"></label>
      <label>They paid ($) <input class="field-input" inputmode="decimal" data-hwc-claim="${e(x.id)}" data-k="paid" value="${$(x.paid)}"></label>
      <label>Notes <input class="field-input" data-hwc-claim="${e(x.id)}" data-k="note" value="${e(x.note)}"></label></div></li>`;
  wrap.innerHTML = `
    <h4 class="hwc-first">The contract</h4>
    <div class="hwc-grid">${txt("company", "Company")}${txt("contractNo", "Contract number")}${d("startedOn", "Starts")}${d("endsOn", "Ends")}${amt("premium", "Yearly price ($)")}${amt("fee", "Service fee per claim ($)")}</div>
    <h4>Claims</h4>
    <ul class="hwc-list">${t.claims.map(row).join("") || `<li class="hwc-empty">No claims yet.</li>`}</ul>
    <div class="hwc-add"><input class="field-input" id="hwcItem" placeholder="Air conditioner" aria-label="Item or system"><input type="date" class="field-input" id="hwcFiled" aria-label="Claim filed on"><button type="button" class="btn btn-sm" data-hwc-act="claim">Add claim</button></div>
    ${A.disputed ? `<p class="hwc-total"><strong>${A.disputed}</strong> claim${A.disputed === 1 ? "" : "s"} in dispute${A.owed ? `, about <strong>${e(H.money(A.owed))}</strong> unpaid` : ""}${A.fees ? `; ${e(H.money(A.fees))} in service fees paid` : ""}</p>` : ""}
    <h4>Appeal and complaint</h4>
    <div class="hwc-grid">${d("appealSentOn", "Appeal sent")}<label>Days for their answer <input class="field-input" inputmode="numeric" data-hwc="responseDays" value="${t.responseDays}"></label>${d("answerOn", "Answered on")}${txt("answer", "Their answer")}${txt("regulator", "Regulator", "State insurance department")}</div>
    ${A.answerDue ? `<p class="hwc-total">Answer expected by <strong>${e(A.answerDue)}</strong></p>` : ""}
    <div class="hwc-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the contract, denial letters, technician reports, independent quotes and maintenance receipts."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="hwc-files" aria-label="Home warranty documents"></label></div>
    <div class="hwc-actions"><button type="button" class="btn btn-primary" data-hwc-doc="appeal">Draft: appeal</button><button type="button" class="btn" data-hwc-doc="reimburse">Draft: reimbursement demand</button><button type="button" class="btn" data-hwc-doc="complaint">Draft: regulator complaint</button></div>
    <div class="hwc-links"><button type="button" class="btn-link" data-hwc-open="small">Small claims</button><button type="button" class="btn-link" data-hwc-open="card">Card billing dispute</button><button type="button" class="btn-link" data-hwc-open="arbitration">Arbitration</button><button type="button" class="btn-link" data-hwc-open="deadlines">Deadlines</button></div>
    <div class="hwc-warn">${H.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openHomeWarranty = async function openHomeWarranty() {
  const H = HomeWarranty, wrap = document.createElement("div");
  wrap.className = "home-warranty";
  const draw = () => renderHomeWarranty(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".hwc-files")) { const n = await addHomeWarrantyDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.hwcClaim) done(H.updateClaim(caseData, x.dataset.hwcClaim, { [x.dataset.k]: x.value }));
    else if (x.dataset.hwc) done(H.set(caseData, { [x.dataset.hwc]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.hwcAct === "claim") done(H.addClaim(caseData, { item: wrap.querySelector("#hwcItem").value, filedOn: wrap.querySelector("#hwcFiled").value, fee: (H.read(caseData).fee / 100) || "" }));
    else if (b.dataset.hwcDel) done(H.removeClaim(caseData, b.dataset.hwcDel));
    else if (b.dataset.hwcDoc) { const r = draftHomeWarrantyDoc(b.dataset.hwcDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.hwcOpen) { wrap.closest("dialog")?.close(); ({ small: () => openSmallClaims?.(), card: () => openBillingDispute?.(), arbitration: () => openArbitration?.(), deadlines: () => openDeadlines?.() })[b.dataset.hwcOpen]?.(); }
  });
  await openDialog({ title: "Home warranty claim denied", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
