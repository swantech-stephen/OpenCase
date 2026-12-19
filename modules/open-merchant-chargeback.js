// Function Module: Customer chargebacks (#1088). Each dispute a customer opened against the business: reason,
// respond-by date, delivery and refund facts, exhibits picked as evidence (with suggestions), and the response.
// Logic in merchant-chargeback.js.
window.cbEsc = function cbEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Case exhibits as { uid, title, tags } for evidence suggestions */
window.chargebackExhibits = function chargebackExhibits() {
  return CaseDocs.exhibits(caseData).map(ex => ({ uid: journalExhibitUid(ex), title: [ex.id, ex.name, ex.userDescription].filter(Boolean).join(" "), tags: ex.tags || [] }));
};

/** Drafts the response to dispute `id` */
window.draftChargebackDoc = function draftChargebackDoc(id) {
  const M = MerchantChargeback, x = M.read(caseData).disputes.find(d => d.id === id);
  if (!x) return { error: `No dispute ${id}.` };
  const title = `Chargeback response: ${x.customer || x.id}`;
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${M.rebuttalHtml(caseData, id, { label: u => { const ex = CaseDocs.exhibits(caseData).find(e => e.uid === u); return ex ? [ex.id, ex.name].filter(Boolean).join(", ") : "(removed)"; } })}</div>`);
  saveCaseState();
  return { title };
};

/** Files documents as exhibits tagged chargeback and picks them as evidence for dispute `id` */
window.addChargebackDocs = async function addChargebackDocs(id, files) {
  const M = MerchantChargeback;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, M.TAG); M.toggleEvidence(caseData, id, journalExhibitUid(ex), true); }
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderMerchantChargeback = function renderMerchantChargeback(wrap, pick) {
  const M = MerchantChargeback, e = cbEsc, t = M.read(caseData), A = M.analysis(caseData), x = t.disputes.find(d => d.id === pick);
  const opts = (map, v, lab = y => y) => Object.entries(map).map(([k, y]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(lab(y))}</option>`).join("");
  const f = (k, l, type = "text", ph = "") => `<label>${l} <input ${type === "date" ? 'type="date"' : type === "money" ? 'inputmode="decimal"' : ""} class="field-input" data-cbf="${k}" value="${e(type === "money" ? (x[k] ? (x[k] / 100).toFixed(2) : "") : x[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  let editor = "";
  if (x) {
    const ex = chargebackExhibits(), S = M.suggestEvidence(caseData, x.id, ex), suggested = new Set(S.needs.flatMap(n => n.have));
    editor = `<div class="cb-editor" data-cb-id="${e(x.id)}">
      <h4>${e(x.customer || x.id)}</h4>
      <div class="cb-grid">${f("customer", "Customer")}${f("amount", "Amount ($)", "money")}<label>Reason <select class="field-input" data-cbf="reason">${opts(M.REASONS, x.reason, r => r.label)}</select></label><label>Status <select class="field-input" data-cbf="status">${opts(M.STATUS, x.status)}</select></label>
        ${f("chargedOn", "Charged on", "date")}${f("notifiedOn", "Dispute opened", "date")}${f("respondBy", "Respond by", "date")}${f("product", "What they bought", "text", "Seed kit")}
        ${f("deliveredOn", "Delivered on", "date")}${f("tracking", "Tracking number")}</div>
      <div class="cb-grid cb-wide">${f("refundPolicy", "Refund policy they agreed to", "text", "Returns within 30 days, shown at checkout")}${f("contacted", "Contact with the customer", "text", "Emailed 3/16, no reply")}</div>
      <h4>Evidence</h4>
      <ul class="cb-needs">${S.needs.map(n => `<li class="${n.have.some(u => x.evidence.includes(u)) ? "cb-met" : ""}">${e(n.what)}</li>`).join("")}</ul>
      <ul class="cb-evidence">${ex.map(y => `<li class="${suggested.has(y.uid) ? "cb-suggested" : ""}"><label><input type="checkbox" data-cb-ev="${e(y.uid)}"${x.evidence.includes(y.uid) ? " checked" : ""}> ${e(y.title || y.uid)}${suggested.has(y.uid) ? ' <span class="cb-badge">matches</span>' : ""}</label></li>`).join("") || `<li class="cb-empty">No documents in the case yet.</li>`}</ul>
      <div class="cb-docs"><label class="btn btn-sm">Add documents<input type="file" multiple hidden class="cb-files" aria-label="Chargeback evidence"></label>
        <button type="button" class="btn btn-primary" data-cb-doc="${e(x.id)}">Draft the response</button><button type="button" class="btn btn-sm" data-cb-del="${e(x.id)}">Remove dispute</button></div>
    </div>`;
  }
  wrap.innerHTML = `
    <div class="cb-grid"><label>Business <input class="field-input" data-cb="business" value="${e(t.business)}" placeholder="Hill Farm Supply"></label><label>Processor <input class="field-input" data-cb="processor" value="${e(t.processor)}" placeholder="Stripe, Square, PayPal"></label></div>
    <h4>Disputes</h4>
    <ul class="cb-list">${t.disputes.map(d => `<li class="${d.id === pick ? "cb-picked" : ""}${A.overdue.includes(d.id) || A.soon.includes(d.id) ? " cb-urgent" : ""}"><button type="button" class="btn-link" data-cb-pick="${e(d.id)}">${e(d.customer || d.id)}</button>
      <span>${d.amount ? e(M.money(d.amount)) : ""} · ${e(M.REASONS[d.reason].label)} · ${e(M.STATUS[d.status])}${d.respondBy && d.status === "open" ? ` · due ${e(d.respondBy)}` : ""}</span></li>`).join("") || `<li class="cb-empty">None yet.</li>`}</ul>
    <div class="cb-add"><input class="field-input" id="cbCustomer" placeholder="Customer" aria-label="Customer name"><input class="field-input" inputmode="decimal" id="cbAmount" placeholder="Amount ($)" aria-label="Amount disputed"><select class="field-input" id="cbReason" aria-label="Reason">${opts(M.REASONS, "not-received", r => r.label)}</select><input type="date" class="field-input" id="cbRespond" aria-label="Respond by date"><button type="button" class="btn btn-sm" data-cb-act="add">Add dispute</button></div>
    ${A.open ? `<p class="cb-total">Open: <strong>${A.open}</strong> · at stake <strong>${e(M.money(A.atStake))}</strong></p>` : ""}
    ${editor}
    <div class="cb-links"><button type="button" class="btn-link" data-cb-open="invoice">Unpaid invoices</button><button type="button" class="btn-link" data-cb-open="deadlines">Deadlines</button></div>
    <div class="cb-warn">${M.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openMerchantChargeback = async function openMerchantChargeback() {
  const M = MerchantChargeback, wrap = document.createElement("div");
  wrap.className = "merchant-chargeback";
  let pick = M.read(caseData).disputes.find(d => d.status === "open")?.id || "";
  const draw = () => renderMerchantChargeback(wrap, pick);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".cb-files")) { const n = await addChargebackDocs(pick, x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.cbEv) done(M.toggleEvidence(caseData, pick, x.dataset.cbEv, x.checked));
    else if (x.dataset.cbf) done(M.updateDispute(caseData, pick, { [x.dataset.cbf]: x.value }));
    else if (x.dataset.cb) done(M.set(caseData, { [x.dataset.cb]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = id => wrap.querySelector(`#${id}`).value;
    if (b.dataset.cbAct === "add") { const r = M.addDispute(caseData, { customer: v("cbCustomer"), amount: v("cbAmount"), reason: v("cbReason"), respondBy: v("cbRespond") }); if (r.dispute) pick = r.dispute.id; done(r); }
    else if (b.dataset.cbPick) { pick = b.dataset.cbPick; draw(); }
    else if (b.dataset.cbDel) { if (done(M.remove(caseData, b.dataset.cbDel))) { pick = ""; draw(); } }
    else if (b.dataset.cbDoc) { const r = draftChargebackDoc(b.dataset.cbDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.cbOpen) { wrap.closest("dialog")?.close(); ({ invoice: () => openUnpaidInvoice?.(), deadlines: () => openDeadlines?.() })[b.dataset.cbOpen]?.(); }
  });
  await openDialog({ title: "Customer chargebacks", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
