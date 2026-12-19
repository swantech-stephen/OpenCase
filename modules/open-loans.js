// Function Module: Loans and debts (#1126). Every loan with its note, balance, payment and next due date, the
// reports the lender asks for, and a one-page summary. Logic in loans.js.
window.lnEsc = function lnEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.lnExhibitLabel = function lnExhibitLabel(uid) { const ex = CaseDocs.exhibits(caseData).find(e => journalExhibitUid(e) === uid); return ex ? `Ex. ${ex.id}` : ""; };

window.draftLoansSummary = function draftLoansSummary({ full = false } = {}) {
  const title = "Loans and what is owed";
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 11pt; color: #000; line-height: 1.4; padding: 20px;">${Loans.summaryHtml(caseData, { full })}</div>`);
  saveCaseState();
  return { title };
};

/** Uploads the note or loan agreement and attaches it to the loan */
window.addLoanNote = async function addLoanNote(loanId, files) {
  if (!files?.length) return null;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) CaseDocs.addTag(caseData, ex, "loan");
  if (added[0]) Loans.update(caseData, loanId, { noteUid: journalExhibitUid(added[0]) });
  saveCaseState(); renderAll();
  return added[0] || null;
};

window.renderLoans = function renderLoans(wrap, pick) {
  const L = Loans, e = lnEsc, ls = L.list(caseData), l = ls.find(x => x.id === pick), t = L.totals(caseData);
  const opts = (map, v) => Object.entries(map).map(([k, x]) => `<option value="${k}"${String(k) === String(v) ? " selected" : ""}>${e(x)}</option>`).join("");
  let editor = "";
  if (l) {
    const moneyKeys = ["original", "balance", "payment"];
    const f = (k, label, type) => `<label>${label} <input ${type === "date" ? 'type="date"' : type === "num" ? 'inputmode="decimal"' : ""} class="field-input" data-lnf="${k}" value="${e(moneyKeys.includes(k) ? (l[k] ? (l[k] / 100).toFixed(2) : "") : l[k] || "")}"></label>`;
    const left = L.paymentsLeft(l);
    editor = `<div class="ln-editor">
      <div class="ln-grid"><label>Kind <select class="field-input" data-lnf="kind">${opts(L.KINDS, l.kind)}</select></label>${f("lender", "Lender")}${f("number", "Loan number")}${f("contact", "Loan officer, phone or email")}
        ${f("balance", "Balance ($)", "num")}${f("balanceAsOf", "Balance as of", "date")}${f("rate", "Rate (%)", "num")}${f("original", "Original amount ($)", "num")}
        ${f("payment", "Payment ($)", "num")}<label>Paid every <select class="field-input" data-lnf="every">${opts({ 1: "Month", 3: "3 months", 6: "6 months", 12: "Year", 0: "At maturity" }, l.every)}</select></label>${f("nextDue", "Next payment due", "date")}${f("maturity", "Comes due in full", "date")}</div>
      <label class="ln-wide">Collateral <input class="field-input" data-lnf="collateral" value="${e(l.collateral)}" placeholder="What the lender can take if it isn't paid"></label>
      ${left != null ? `<p class="ln-left">${left === Infinity ? "At this rate the payment doesn't cover the interest." : `About ${left} payment${left === 1 ? "" : "s"} left at this balance, rate and payment (an estimate; the lender's statement controls).`}</p>` : ""}
      <div class="ln-row">${l.noteUid ? `<span>Note: <strong>${e(lnExhibitLabel(l.noteUid) || "attached")}</strong></span>` : ""}<label class="btn btn-sm">${l.noteUid ? "Replace" : "Add"} the note<input type="file" accept="application/pdf,image/*" hidden class="ln-note" aria-label="Loan note or agreement"></label>
        <button type="button" class="btn btn-sm" data-ln-act="paid">Paid</button><button type="button" class="btn btn-sm" data-ln-act="paidoff">Paid off</button><button type="button" class="btn btn-sm" data-ln-del="${e(l.id)}">Remove loan</button></div>
      <h4>Reports the lender asks for</h4>
      <ul class="ln-list">${(l.reports || []).filter(r => !r.done).map(r => `<li><span><strong>${e(r.due)}</strong> · ${e(r.what)}${r.every ? ` · every ${r.every} mo` : ""}</span><button type="button" class="btn btn-sm" data-ln-sent="${e(r.id)}">Sent</button></li>`).join("") || `<li class="ln-empty">None.</li>`}</ul>
      <div class="ln-add"><input class="field-input" id="lnrWhat" placeholder="Yearly financial statement" aria-label="Report the lender asks for"><input type="date" class="field-input" id="lnrDue" aria-label="Report due"><select class="field-input" id="lnrEvery" aria-label="Report repeats">${opts({ 12: "Yearly", 6: "Every 6 months", 3: "Quarterly", 1: "Monthly", 0: "Once" }, 12)}</select><button type="button" class="btn btn-sm" data-ln-act="report">Add report</button></div>
    </div>`;
  }
  wrap.innerHTML = `
    <p class="field-hint">Every loan in one place, with the note. Payments, the date each comes due in full and reports for the lender go on your deadlines. The lender's statement controls; this shows what you entered.</p>
    <p class="ln-summary">${t.loans} loan${t.loans === 1 ? "" : "s"} · ${e(L.money(t.owed))} owed · about ${e(L.money(t.perMonth))} a month</p>
    <ul class="ln-list">${ls.map(x => `<li class="${x.id === pick ? "ln-picked" : ""}${x.paidOff ? " ln-done" : ""}"><button type="button" class="btn-link" data-ln-pick="${e(x.id)}">${e(L.KINDS[x.kind])}: ${e(x.lender)}</button><span>${x.paidOff ? `paid off ${e(x.paidOff)}` : `${x.balance ? e(L.money(x.balance)) : ""}${x.nextDue ? ` · next ${e(x.nextDue)}` : ""}`}</span></li>`).join("") || `<li class="ln-empty">No loans yet.</li>`}</ul>
    <div class="ln-add"><select class="field-input" id="lnKind" aria-label="Loan kind">${opts(L.KINDS, "operating")}</select><input class="field-input" id="lnLender" placeholder="Lender" aria-label="Lender"><button type="button" class="btn btn-sm" data-ln-act="add">Add loan</button><button type="button" class="btn btn-sm" data-ln-act="print"${ls.length ? "" : " disabled"}>Print summary</button></div>
    ${editor}
    <div class="ln-warn">${L.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openLoans = async function openLoans() {
  const L = Loans, wrap = document.createElement("div");
  wrap.className = "loans";
  let pick = L.list(caseData).find(x => !x.paidOff)?.id || L.list(caseData)[0]?.id || "";
  const draw = () => renderLoans(wrap, pick);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); renderDeadlines?.(); draw(); return true; };
  draw();
  wrap.addEventListener("change", async ev => {
    const el = ev.target;
    if (el.matches(".ln-note")) { await addLoanNote(pick, el.files); draw(); return; }
    if (el.dataset.lnf) done(L.update(caseData, pick, { [el.dataset.lnf]: el.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = id => wrap.querySelector(`#${id}`).value, act = b.dataset.lnAct;
    if (act === "add") { const r = L.add(caseData, { kind: v("lnKind"), lender: v("lnLender") }); if (r.loan) pick = r.loan.id; done(r); }
    else if (act === "paid") { const r = L.paid(caseData, pick, {}); if (done(r)) notify(r.loan.nextDue ? `Next payment ${r.loan.nextDue}.` : "Payment recorded.", "success"); }
    else if (act === "paidoff") done(L.update(caseData, pick, { paidOff: new Date().toISOString().slice(0, 10) }));
    else if (act === "report") done(L.addReport(caseData, pick, { what: v("lnrWhat"), due: v("lnrDue"), every: v("lnrEvery") }));
    else if (act === "print") { const r = draftLoansSummary(); notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.lnSent) done(L.reportSent(caseData, pick, b.dataset.lnSent));
    else if (b.dataset.lnPick) { pick = b.dataset.lnPick; draw(); }
    else if (b.dataset.lnDel) { if (done(L.remove(caseData, b.dataset.lnDel))) { pick = L.list(caseData)[0]?.id || ""; draw(); } }
  });
  await openDialog({ title: "Loans and debts", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
