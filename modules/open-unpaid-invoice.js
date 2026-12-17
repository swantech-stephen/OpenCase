// Function Module: Unpaid invoices (#893). The client, the agreement, invoices, payments, proof, the balance and the
// demand, with drafts. Logic in unpaid-invoice.js.
window.upiEsc = function upiEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the statement of account ("statement"), the final demand ("demand") or the small claims worksheet ("worksheet") */
window.draftUnpaidInvoiceDoc = function draftUnpaidInvoiceDoc(which = "demand") {
  const U = UnpaidInvoice;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "statement" ? ["Statement of account", U.statementHtml(caseData, { name })]
    : which === "demand" ? ["Final demand for payment", U.demandHtml(caseData, { name })]
    : which === "worksheet" ? ["Small claims worksheet: unpaid invoices", U.worksheetHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is statement, demand or worksheet." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderUnpaidInvoice = function renderUnpaidInvoice(wrap) {
  const U = UnpaidInvoice, e = upiEsc, t = U.read(caseData), a = U.account(caseData), d = U.dates(caseData);
  const states = Object.keys(window.Limitations?.LIMITS || {});
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-upi="${k}" value="${e(k === "lateFeePct" ? (t.lateFeePct || "") : t[k])}"></label>`;
  wrap.innerHTML = `
    ${a.total ? `<p class="upi-due">Owed: ${e(U.money(a.total))}${a.fees ? ` <small>(${e(U.money(a.balance))} plus ${e(U.money(a.fees))} late fees)</small>` : ""}${d.limitBy ? ` · time limit to sue ${e(d.limitBy)} <small>(${e(d.cite)})</small>` : ""}</p>` : ""}
    <h4 class="upi-first">The client and the agreement</h4>
    <div class="upi-grid">
      ${inp("client", "Client (legal name)")}${inp("clientContact", "Client's address or email")}
      <label>State <select class="field-input" data-upi="state"><option value="">—</option>${[...new Set([...states, "NY", "IL", "CA"])].sort().map(s => `<option value="${s}"${t.state === s ? " selected" : ""}>${s}</option>`).join("")}</select></label>
      <label>Agreement <select class="field-input" data-upi="agreement"><option value="">—</option>${Object.entries(U.AGREEMENT).map(([k, l]) => `<option value="${k}"${t.agreement === k ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      ${inp("agreedOn", "Agreed on", "date")}${inp("work", "The work")}${inp("lateFeePct", "Late fee in the agreement (% a month)", "num")}</div>
    <div class="upi-checks"><label class="upi-check"><input type="checkbox" data-upi="freelancer"${t.freelancer ? " checked" : ""}> I'm an individual freelancer (not a company with employees)</label></div>
    <h4>Invoices</h4>
    ${a.rows.length ? `<table class="upi-table"><thead><tr><th>Invoice</th><th>Due</th><th>Amount</th><th>Balance</th><th></th></tr></thead><tbody>${a.rows.map(r => `<tr><td>${e(r.number || "—")}${r.date ? ` <small>${e(r.date)}</small>` : ""}</td><td class="${r.daysLate ? "upi-late" : ""}">${e(r.due)}${r.daysLate ? ` <small>(${r.daysLate} days late)</small>` : ""}</td><td class="upi-num">${e(U.money(r.amount))}</td><td class="upi-num">${e(U.money(r.balance))}</td><td><button type="button" class="btn btn-sm" data-upi-remove="invoices" data-id="${e(r.id)}" aria-label="Remove invoice ${e(r.number || r.date)}">Remove</button></td></tr>`).join("")}</tbody></table>` : ""}
    <div class="upi-add" data-list="invoice">
      <input class="field-input" data-new="number" placeholder="Invoice number" aria-label="Invoice number">
      <label class="upi-mini">Invoice date<input type="date" class="field-input" data-new="date" aria-label="Invoice date"></label>
      <input class="field-input" inputmode="decimal" data-new="amount" placeholder="Amount ($)" aria-label="Invoice amount">
      <label class="upi-mini">Due (blank: 30 days later)<input type="date" class="field-input" data-new="dueOn" aria-label="Due date"></label>
      <button type="button" class="btn" data-upi-add="invoice">Add invoice</button></div>
    <h4>Payments received</h4>
    <ul class="upi-list">${t.payments.map(x => `<li><span>${e(U.money(x.amount))}${x.on ? ` · ${e(x.on)}` : ""}${x.invoiceId ? ` · invoice ${e((t.invoices.find(i => i.id === x.invoiceId) || {}).number || "")}` : ""}${x.note ? ` · ${e(x.note)}` : ""}</span><button type="button" class="btn btn-sm" data-upi-remove="payments" data-id="${e(x.id)}" aria-label="Remove payment ${e(U.money(x.amount))}">Remove</button></li>`).join("")}</ul>
    <div class="upi-add" data-list="payment">
      <label class="upi-mini">Paid on<input type="date" class="field-input" data-new="on" aria-label="Payment date"></label>
      <input class="field-input" inputmode="decimal" data-new="amount" placeholder="Amount ($)" aria-label="Payment amount">
      <select class="field-input" data-new="invoiceId" aria-label="For invoice"><option value="">Oldest invoice first</option>${t.invoices.map(i => `<option value="${e(i.id)}">${e(i.number || i.date || U.money(i.amount))}</option>`).join("")}</select>
      <button type="button" class="btn" data-upi-add="payment">Add payment</button></div>
    <h4>Proof the work was done</h4>
    <ul class="upi-list">${t.proof.map(x => `<li><span>${x.on ? `${e(x.on)} · ` : ""}${e(x.what)}</span><button type="button" class="btn btn-sm" data-upi-remove="proof" data-id="${e(x.id)}" aria-label="Remove proof ${e(x.what.slice(0, 40))}">Remove</button></li>`).join("")}</ul>
    <div class="upi-add" data-list="proof">
      <label class="upi-mini">Date<input type="date" class="field-input" data-new="on" aria-label="Proof date"></label>
      <input class="field-input upi-span" data-new="what" placeholder="Delivered files, approval email, photos" aria-label="Proof">
      <button type="button" class="btn" data-upi-add="proof">Add proof</button></div>
    <h4>The demand</h4>
    <div class="upi-grid">${inp("demandSentOn", "Final demand sent", "date")}<label>Days to pay <input inputmode="numeric" class="field-input" data-upi="demandDays" value="${e(t.demandDays)}"></label></div>
    <div class="upi-actions">
      <button type="button" class="btn" data-upi-doc="statement">Draft: statement of account</button>
      <button type="button" class="btn btn-primary" data-upi-doc="demand">Draft: final demand</button>
      <button type="button" class="btn" data-upi-doc="worksheet">Draft: small claims worksheet</button></div>
    <div class="upi-links">
      <button type="button" class="btn-link" data-upi-open="smallclaims">Small claims</button>
      <button type="button" class="btn-link" data-upi-open="collect">Collect a judgment</button>
      <button type="button" class="btn-link" data-upi-open="contractor">Contractor dispute</button></div>
    <div class="upi-warn">${U.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openUnpaidInvoice = async function openUnpaidInvoice() {
  const U = UnpaidInvoice, wrap = document.createElement("div");
  wrap.className = "unpaid-invoice";
  const draw = () => renderUnpaidInvoice(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => { const x = ev.target; if (x.dataset.upi) done(U.set(caseData, { [x.dataset.upi]: x.type === "checkbox" ? x.checked : x.value })); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.upiAdd) {
      const f = {}; wrap.querySelectorAll(`.upi-add[data-list="${b.dataset.upiAdd}"] [data-new]`).forEach(i => { f[i.dataset.new] = i.value; });
      done(b.dataset.upiAdd === "invoice" ? U.addInvoice(caseData, f) : b.dataset.upiAdd === "payment" ? U.addPayment(caseData, f) : U.addProof(caseData, f));
    } else if (b.dataset.upiRemove) done(U.remove(caseData, b.dataset.upiRemove, b.dataset.id));
    else if (b.dataset.upiDoc) { const r = draftUnpaidInvoiceDoc(b.dataset.upiDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.upiOpen) {
      wrap.closest("dialog")?.close();
      ({ smallclaims: () => openSmallClaims?.(), collect: () => openJudgmentCollection?.(), contractor: () => openContractorDispute?.() })[b.dataset.upiOpen]();
    }
  });
  await openDialog({ title: "Unpaid invoices", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
