// Function Module: Car repossession (#804). The loan, the repossession, the notice and sale, the deficiency
// figures and letters. Logic in repossession.js.
window.rpEsc = function rpEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the accounting request (which = "accounting") or the deficiency dispute ("dispute"); returns { title } or { error } */
window.draftRepoLetter = function draftRepoLetter(which = "accounting") {
  const R = Repossession, r = R.read(caseData);
  if (!r.lender) return { error: "Enter the lender first." };
  const me = getDocumentContext().activeParty || "";
  const [title, html] = which === "accounting" ? [`Deficiency explanation request to ${r.lender}`, R.accountingHtml(caseData, { me })] : which === "dispute" ? [`Deficiency dispute to ${r.lender}`, R.disputeHtml(caseData, { me })] : [];
  if (!title) return { error: "Letter is accounting or dispute." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderRepossession = function renderRepossession(wrap) {
  const R = Repossession, e = rpEsc, r = R.read(caseData), f = R.figures(caseData);
  const MONEY = new Set(["amountFinanced", "financeCharge", "balanceAtRepo", "repoExpenses", "salePrice", "valuation", "deficiencyClaimed"]);
  const fl = (k, label, attrs = "") => `<label>${e(label)} <input class="field-input" data-rp="${k}" value="${e(MONEY.has(k) ? (r[k] == null ? "" : (r[k] / 100).toFixed(2)) : r[k])}" ${MONEY.has(k) ? 'inputmode="decimal"' : ""} ${attrs}></label>`;
  const d = k => 'type="date"';
  wrap.innerHTML = `
    <p class="field-hint">After a repossession, the lender usually has to send a notice before selling the car, sell it in a commercially reasonable way, and explain any deficiency it claims. Keep every letter and envelope.</p>
    ${f.computed != null ? `<p class="rp-total">Balance plus expenses less the sale price: <strong>${e(R.money(f.computed))}</strong>${r.deficiencyClaimed != null ? ` · lender claims ${e(R.money(r.deficiencyClaimed))}${f.gap ? ` (${f.gap > 0 ? "+" : ""}${e(R.money(f.gap))})` : ""}` : ""}${f.priceShare != null ? ` · sold for ${Math.round(f.priceShare * 100)}% of value` : ""}</p>` : ""}
    <h3 class="rp-h">The loan</h3>
    <div class="rp-grid">${fl("lender", "Lender")}${fl("account", "Account number")}${fl("vehicle", "Vehicle")}${fl("vin", "VIN")}
      <label class="rp-wide">Lender's address <input class="field-input" data-rp="lenderAddress" value="${e(r.lenderAddress)}"></label>
      ${fl("contractOn", "Contract date", d())}${fl("amountFinanced", "Amount financed")}${fl("financeCharge", "Finance charge (from the contract)")}${fl("defaultOn", "Missed payment", d())}</div>
    <h3 class="rp-h">The repossession</h3>
    <div class="rp-grid">${fl("repoOn", "Repossessed", d())}${fl("balanceAtRepo", "Balance then")}
      <label class="rp-check"><input type="checkbox" data-rp-flag="breachOfPeace"${r.breachOfPeace ? " checked" : ""}> Not peaceful (objection, locked garage, threat)</label>
      ${r.breachOfPeace ? `<label class="rp-wide">What happened <input class="field-input" data-rp="breachNote" value="${e(r.breachNote)}"></label>` : ""}
      <label class="rp-wide">Personal property left in the car <input class="field-input" data-rp="propertyLeft" value="${e(r.propertyLeft)}"></label>
      ${fl("propertyRequestedOn", "Asked for it back", d())}${fl("propertyReturnedOn", "Got it back", d())}</div>
    <h3 class="rp-h">Notice and sale</h3>
    <div class="rp-grid">${fl("noticeOn", "Notice of sale dated", d())}
      <label>Kind of sale <select class="field-input" data-rp="saleKind">${Object.entries(R.SALES).map(([k, l]) => `<option value="${k}"${r.saleKind === k ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      ${fl("saleOn", "Sold on", d())}${fl("salePrice", "Sale price")}${fl("valuation", "Value (guide or appraisal)")}${fl("repoExpenses", "Expenses charged")}</div>
    <h3 class="rp-h">The deficiency</h3>
    <div class="rp-grid">${fl("deficiencyClaimed", "Deficiency claimed")}${fl("deficiencyLetterOn", "Letter dated", d())}${fl("explanationRequestedOn", "Explanation asked for", d())}${fl("explanationReceivedOn", "Explanation received", d())}</div>
    <div class="rp-actions">
      <button type="button" class="btn btn-primary" data-rp-letter="accounting">Draft: ask for the explanation and accounting</button>
      <button type="button" class="btn" data-rp-letter="dispute">Draft: dispute the deficiency</button>
    </div>
    <div class="rp-warn">${R.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <p class="field-hint">Article 9 rules are adopted by each state with its own changes, and some states add consumer rules (such as a right to reinstate). Information, not legal advice.</p>`;
};

window.openRepossession = async function openRepossession() {
  const wrap = document.createElement("div");
  wrap.className = "repossession";
  const draw = () => renderRepossession(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.rp) done(Repossession.set(caseData, { [t.dataset.rp]: t.value }));
    else if (t.dataset.rpFlag) done(Repossession.set(caseData, { [t.dataset.rpFlag]: t.checked }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button[data-rp-letter]");
    if (!b) return;
    const r = draftRepoLetter(b.dataset.rpLetter);
    if (r.error) return notify(r.error, "error");
    notify(`Drafted "${r.title}".`, "success");
  });
  await openDialog({ title: "Car repossession", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
