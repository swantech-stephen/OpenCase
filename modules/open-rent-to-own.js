// Function Module: Rent-to-own agreement (#1032). The agreement, payments with fees, contacts about missed payments,
// documents (exhibits) and drafts. Logic in rent-to-own.js.
window.rtoEsc = function rtoEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts an early purchase request ("epo"), a fee dispute ("fees") or an attorney general complaint ("complaint") */
window.draftRentToOwnDoc = function draftRentToOwnDoc(which = "epo") {
  const R = RentToOwn, t = R.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const map = { epo: ["Rent-to-own early purchase request", R.epoHtml], fees: ["Rent-to-own fee dispute", R.feeHtml], complaint: ["Rent-to-own complaint", R.complaintHtml] };
  if (!map[which]) return { error: "Document is epo, fees or complaint." };
  if (!t.store) return { error: "Enter the store first." };
  const [title, fn] = map[which];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name })}</div>`);
  saveCaseState();
  return { title };
};

/** Files the agreement, receipts, payment history, notices and texts as exhibits tagged rent-to-own */
window.addRentToOwnDocs = async function addRentToOwnDocs(files) {
  const R = RentToOwn;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, R.TAG); ex.rentToOwn = { at: new Date().toISOString() }; }
  R.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderRentToOwn = function renderRentToOwn(wrap) {
  const R = RentToOwn, e = rtoEsc, t = R.read(caseData), A = R.analysis(caseData);
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  const cash = c => (c ? (c / 100).toFixed(2) : "");
  const f = (k, l, val, type = "text") => `<label class="rto-mini">${l}<input${type === "date" ? ' type="date"' : ""}${type === "money" || type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-rto-field="${k}" value="${e(val)}"></label>`;
  wrap.innerHTML = `
    <div class="rto-fields">${f("store", "Store", t.store)}${f("items", "Items", t.items)}${f("startOn", "Started", t.startOn, "date")}${f("payment", "Payment $", cash(t.payment), "money")}
      <label class="rto-mini">How often<select class="field-input" data-rto-field="frequency">${opts(R.FREQUENCY, t.frequency)}</select></label>${f("count", "Number of payments", t.count || "", "num")}${f("cashPrice", "Cash price $", cash(t.cashPrice), "money")}
      ${f("reinstateDays", "Days to reinstate (agreement)", t.reinstateDays || "", "num")}${f("missedOn", "Missed a payment on", t.missedOn, "date")}</div>
    <fieldset class="rto-shown"><legend>The agreement showed</legend>${Object.entries(R.DISCLOSURES).map(([k, l]) => `<label class="rto-check"><input type="checkbox" data-rto-shown="${k}"${t.shown[k] ? " checked" : ""}> ${e(l)}</label>`).join("")}</fieldset>
    ${A.total ? `<p class="rto-total">Total to own: <strong>${e(R.money(A.total))}</strong>${A.ratio ? ` (${A.ratio}× cash price)` : ""}. Paid ${e(R.money(A.paid))}${A.fees ? `, fees ${e(R.money(A.fees))}` : ""}.</p>` : ""}
    <h4>Payments and fees</h4>
    <ul class="rto-list">${t.payments.map(x => `<li><div class="rto-row"><span><strong>${e(x.id)}</strong> ${e(x.date)}: ${e(R.money(x.amount))}${x.fee ? `, fee ${e(R.money(x.fee))}` : ""}${A.highFees.includes(x.id) ? ` <em class="rto-near">high fee</em>` : ""}</span>
      <button type="button" class="btn btn-sm" data-rto-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div></li>`).join("") || `<li class="rto-empty">None yet.</li>`}</ul>
    <div class="rto-add"><label class="rto-mini">Date<input type="date" class="field-input" id="rtoPayDate"></label><input class="field-input rto-short" id="rtoPayAmount" inputmode="decimal" placeholder="Paid $" aria-label="Paid">
      <input class="field-input rto-short" id="rtoPayFee" inputmode="decimal" placeholder="Fee $" aria-label="Fee"><button type="button" class="btn btn-sm" data-rto-act="payment">Add</button></div>
    <h4>Calls, visits and letters about payments</h4>
    <ul class="rto-list">${t.contacts.map(x => `<li><div class="rto-row"><span><strong>${e(x.id)}</strong> ${e(x.date)}: ${e(R.CONTACTS[x.kind])}${x.note ? `: ${e(x.note)}` : ""}${A.pressure.includes(x.id) ? ` <em class="rto-near">write it down</em>` : ""}</span>
      <button type="button" class="btn btn-sm" data-rto-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div></li>`).join("") || `<li class="rto-empty">None yet.</li>`}</ul>
    <div class="rto-add"><label class="rto-mini">Date<input type="date" class="field-input" id="rtoContactDate"></label><label class="rto-mini">What<select class="field-input" id="rtoContactKind">${opts(R.CONTACTS, "call")}</select></label>
      <input class="field-input" id="rtoContactNote" placeholder="Who and what was said" aria-label="Who and what was said"><button type="button" class="btn btn-sm" data-rto-act="contact">Add</button></div>
    <div class="rto-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the agreement, receipts, the payment history, notices and texts."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="rto-files" aria-label="Rent-to-own documents"></label></div>
    <div class="rto-actions"><button type="button" class="btn btn-primary" data-rto-doc="epo">Draft: early purchase request</button><button type="button" class="btn" data-rto-doc="fees">Draft: fee dispute</button><button type="button" class="btn" data-rto-doc="complaint">Draft: attorney general complaint</button></div>
    <div class="rto-links"><button type="button" class="btn-link" data-rto-open="deadlines">Deadlines</button></div>
    <div class="rto-warn">${R.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openRentToOwn = async function openRentToOwn() {
  const R = RentToOwn, wrap = document.createElement("div");
  wrap.className = "rent-to-own";
  const draw = () => renderRentToOwn(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`)?.value || "";
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".rto-files")) { const n = await addRentToOwnDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.rtoShown) done(R.set(caseData, { shown: { [x.dataset.rtoShown]: x.checked } }));
    else if (x.dataset.rtoField) done(R.set(caseData, { [x.dataset.rtoField]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.rtoAct) {
      const r = b.dataset.rtoAct === "payment" ? R.addPayment(caseData, { date: v("rtoPayDate"), amount: v("rtoPayAmount"), fee: v("rtoPayFee") })
        : R.addContact(caseData, { date: v("rtoContactDate"), kind: v("rtoContactKind"), note: v("rtoContactNote") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    }
    else if (b.dataset.rtoDel) done(R.remove(caseData, b.dataset.rtoDel));
    else if (b.dataset.rtoDoc) { const r = draftRentToOwnDoc(b.dataset.rtoDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.rtoOpen) { wrap.closest("dialog")?.close(); openDeadlines?.(); }
  });
  await openDialog({ title: "Rent-to-own agreement", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
