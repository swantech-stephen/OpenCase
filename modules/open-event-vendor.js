// Function Module: Wedding or event vendor (#970). The contract and clauses, payments, what happened, documents
// (exhibits), the refund owed and drafts. Logic in event-vendor.js.
window.evtEsc = function evtEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the demand letter ("demand"), a card dispute statement ("card") or an attorney general complaint ("complaint") */
window.draftEventVendorDoc = function draftEventVendorDoc(which = "demand") {
  const V = EventVendor, t = V.read(caseData), name = getDocumentContext?.().activeParty?.name || "", who = t.vendor || "event vendor";
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  const [title, html] = which === "demand" ? [`Refund demand: ${who}`, V.demandHtml(caseData, { name, label })]
    : which === "card" ? [`Card dispute statement: ${who}`, V.cardHtml(caseData, { name })]
    : which === "complaint" ? [`Attorney general complaint: ${who}`, V.complaintHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is demand, card or complaint." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the contract, receipts, messages and photos as exhibits tagged event-vendor */
window.addEventVendorDocs = async function addEventVendorDocs(files) {
  const V = EventVendor;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const vendor = V.read(caseData).vendor;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, V.TAG); ex.eventVendor = { vendor, at: new Date().toISOString() }; }
  V.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderEventVendor = function renderEventVendor(wrap) {
  const V = EventVendor, e = evtEsc, t = V.read(caseData), A = V.analysis(caseData);
  const $ = c => (c ? (c / 100).toFixed(2) : "");
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-evt="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const wide = (k, l, ph = "") => `<label class="evt-wide">${l} <textarea class="field-input" rows="2" data-evt="${k}"${ph ? ` placeholder="${e(ph)}"` : ""}>${e(t[k])}</textarea></label>`;
  const amt = (k, l) => `<label>${l} <input class="field-input" inputmode="decimal" data-evt="${k}" value="${$(t[k])}"></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-evt="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map, blank) => `<label>${l} <select class="field-input" data-evt="${k}">${blank ? `<option value="">${blank}</option>` : ""}${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="evt-first">The contract</h4>
    <div class="evt-grid">${txt("vendor", "Vendor")}${sel("service", "Service", V.SERVICES)}${d("contractOn", "Signed on")}${d("eventOn", "Event date")}${amt("total", "Contract total ($)")}${txt("state", "State", "CA")}
      ${wide("cancelClause", "Cancellation or refund clause, word for word", "Deposit is non-refundable. Cancellations within 90 days owe 50%.")}${wide("forceMajeure", "Force majeure or acts-of-God clause (if any)")}</div>
    <h4>Payments</h4>
    <ul class="evt-list">${t.payments.map(x => `<li><span><strong>${e(V.money(x.amount))}</strong>${x.on ? ` · ${e(x.on)}` : ""} · ${e(V.METHODS[x.method])}</span><button type="button" class="btn btn-sm" data-evt-del="${e(x.id)}" aria-label="Remove payment ${e(x.id)}">Remove</button></li>`).join("") || `<li class="evt-empty">None yet.</li>`}</ul>
    <div class="evt-add"><input class="field-input" id="evtAmt" inputmode="decimal" placeholder="Amount ($)" aria-label="Payment amount"><input type="date" class="field-input" id="evtOn" aria-label="Paid on"><select class="field-input" id="evtMethod" aria-label="Paid by">${Object.entries(V.METHODS).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select><button type="button" class="btn btn-sm" data-evt-act="pay">Add payment</button></div>
    <h4>What happened</h4>
    <div class="evt-grid">${sel("problem", "Problem", V.PROBLEMS, "(choose)")}${d("cancelledOn", "Cancelled on")}${amt("refunded", "Already refunded ($)")}
      ${t.problem === "mine" ? amt("vendorKeeps", "Vendor says it can keep ($)") : ""}${["partial", "poor"].includes(t.problem) ? amt("valueDelivered", "Fair value of what was delivered ($)") : ""}
      ${wide("whatHappened", "In your words", "The photographer texted the morning of the wedding that she was sick and never sent a replacement.")}</div>
    <div class="evt-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the contract, receipts, and messages."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="evt-files" aria-label="Event vendor documents"></label></div>
    <div class="evt-info"><p>Paid <strong>${e(V.money(A.paid))}</strong>${t.refunded ? ` · refunded ${e(V.money(t.refunded))}` : ""}${A.keep ? ` · less ${e(V.money(A.keep))}` : ""} · ask for <strong>${e(V.money(A.ask))}</strong></p></div>
    <h4>Asking for the refund</h4>
    <div class="evt-grid">${d("demandSentOn", "Demand sent on")}<label>Days to answer <input class="field-input" inputmode="numeric" data-evt="responseDays" value="${t.responseDays}"></label>${txt("answer", "Their answer")}</div>
    <div class="evt-actions"><button type="button" class="btn btn-primary" data-evt-doc="demand">Draft: refund demand</button>${A.byCard ? `<button type="button" class="btn" data-evt-doc="card">Draft: card dispute statement</button>` : ""}<button type="button" class="btn" data-evt-doc="complaint">Draft: attorney general complaint</button></div>
    <div class="evt-links"><button type="button" class="btn-link" data-evt-open="card">Card billing dispute</button><button type="button" class="btn-link" data-evt-open="small">Small claims</button><button type="button" class="btn-link" data-evt-open="deadlines">Deadlines</button></div>
    <div class="evt-warn">${V.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openEventVendor = async function openEventVendor() {
  const V = EventVendor, wrap = document.createElement("div");
  wrap.className = "event-vendor";
  const draw = () => renderEventVendor(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".evt-files")) { const n = await addEventVendorDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.evt) done(V.set(caseData, { [x.dataset.evt]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.evtAct === "pay") done(V.addPayment(caseData, { amount: wrap.querySelector("#evtAmt").value, on: wrap.querySelector("#evtOn").value, method: wrap.querySelector("#evtMethod").value }));
    else if (b.dataset.evtDel) done(V.removePayment(caseData, b.dataset.evtDel));
    else if (b.dataset.evtDoc) { const r = draftEventVendorDoc(b.dataset.evtDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.evtOpen) { wrap.closest("dialog")?.close(); ({ card: () => openBillingDispute?.(), small: () => openSmallClaims?.(), deadlines: () => openDeadlines?.() })[b.dataset.evtOpen]?.(); }
  });
  await openDialog({ title: "Wedding or event vendor", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
