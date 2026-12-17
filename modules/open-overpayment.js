// Function Module: Benefit overpayment (#828). The notice, the fault checklist and a monthly budget, the deadlines,
// and drafts of an appeal, a waiver request outline and a lower repayment rate request. Logic in overpayment.js.
window.ovpEsc = function ovpEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the appeal ("appeal"), the waiver outline ("waiver") or the lower-rate request ("rate") */
window.draftOverpaymentDoc = function draftOverpaymentDoc(which = "waiver") {
  const O = Overpayment, t = O.read(caseData);
  if (!t.noticeOn) return { error: "Enter the date on the overpayment notice first." };
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "appeal" ? ["letter", "Appeal of overpayment", O.appealHtml(caseData, { name })]
    : which === "waiver" ? ["brief", "Outline: overpayment waiver request", O.waiverOutlineHtml(caseData)]
    : which === "rate" ? ["letter", "Request for a lower repayment rate", O.lowerRateHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is appeal, waiver or rate." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderOverpayment = function renderOverpayment(wrap) {
  const O = Overpayment, e = ovpEsc, t = O.read(caseData), d = O.dates(caseData), b = O.budget(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-ovp="${k}" value="${e(t[k])}"></label>`;
  const dollars = (k, label) => `<label>${label} <input class="field-input" data-ovp="${k}" value="${t[k] ? (t[k] / 100).toFixed(2) : ""}" inputmode="decimal"></label>`;
  const sel = (k, label, opts, cls = "") => `<label${cls ? ` class="${cls}"` : ""}>${label} <select class="field-input" data-ovp="${k}"><option value="">—</option>${Object.entries(opts).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const line = x => `<li class="ovp-item"><span>${e(x.label)} <span class="ovp-meta">${e(O.money(x.amount))}/mo</span></span><button type="button" class="btn btn-small" data-ovp-del="${e(x.id)}">Remove</button></li>`;
  wrap.innerHTML = `
    <p class="field-hint">Two separate requests: an <strong>appeal</strong> says the overpayment is wrong; a <strong>waiver</strong> agrees it happened but asks not to repay because it wasn't your fault and repaying would be a hardship. You can ask for both.</p>
    <div class="ovp-grid">
      ${sel("program", "Program", Object.fromEntries(Object.entries(O.PROGRAMS).map(([k, p]) => [k, p.name])), "ovp-wide")}
      ${inp("noticeOn", "Notice date", "date")}${dollars("amount", "Amount claimed")}${inp("periodFrom", "Overpaid from", "date")}${inp("periodTo", "Overpaid to", "date")}
      <label class="ovp-wide">Reason on the notice <input class="field-input" data-ovp="reason" value="${e(t.reason)}"></label>
      ${sel("collection", "How they collect", O.COLLECTION)}${dollars("withheldMonthly", "Taken per month")}
      <label>Days to appeal (from notice) <input class="field-input" data-ovp="appealDays" value="${t.appealDays || ""}" inputmode="numeric" placeholder="${O.PROGRAMS[t.program]?.appealDays || ""}"></label>
      ${sel("reportedChange", "Did you report the change?", { yes: "Yes", no: "No", na: "Nothing to report" })}${inp("reportedOn", "Reported on", "date")}${inp("reportedHow", "Reported how")}
      ${inp("appealFiledOn", "Appeal filed", "date")}${inp("waiverFiledOn", "Waiver filed", "date")}${inp("rateFiledOn", "Lower rate asked", "date")}</div>
    ${d.appealBy || d.stopBy ? `<p class="ovp-total">${d.stopBy ? `Ask to stop collection by <strong>${e(d.stopBy)}</strong> · ` : ""}${d.appealBy ? `appeal by <strong>${e(d.appealBy)}</strong>` : ""}</p>` : ""}
    <h3 class="ovp-h">Monthly budget</h3>
    <div class="ovp-cols"><div><h4>Income</h4><ul class="ovp-list">${t.budget.filter(x => x.kind === "income").map(line).join("") || '<li class="field-hint">None yet.</li>'}</ul></div>
      <div><h4>Expenses</h4><ul class="ovp-list">${t.budget.filter(x => x.kind === "expense").map(line).join("") || '<li class="field-hint">None yet.</li>'}</ul></div></div>
    <div class="ovp-add"><select class="field-input" name="kind"><option value="expense">Expense</option><option value="income">Income</option></select><input class="field-input" name="label" placeholder="Rent, food, Social Security…"><input class="field-input" name="amount" placeholder="Per month" inputmode="decimal"><button type="button" class="btn" data-ovp-go="budget">Add</button></div>
    ${b.income || b.expenses ? `<p class="ovp-total">Income ${e(O.money(b.income))} · expenses ${e(O.money(b.expenses))} · <strong>${b.left < 0 ? `short ${e(O.money(-b.left))}` : `left ${e(O.money(b.left))}`}</strong> a month</p>` : ""}
    <div class="ovp-actions">
      <button type="button" class="btn btn-primary" data-ovp-doc="waiver">Draft: waiver request outline</button>
      <button type="button" class="btn" data-ovp-doc="appeal">Draft: appeal letter</button>
      <button type="button" class="btn" data-ovp-doc="rate">Draft: lower repayment rate</button>
    </div>
    <div class="ovp-warn">${O.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">The notice controls the dates. Information, not legal advice.</p>`;
};

window.openOverpayment = async function openOverpayment() {
  const O = Overpayment, wrap = document.createElement("div");
  wrap.className = "overpayment";
  const draw = () => renderOverpayment(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => { const x = ev.target; if (x.dataset.ovp) done(O.set(caseData, { [x.dataset.ovp]: x.value })); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.ovpDoc) { const r = draftOverpaymentDoc(b.dataset.ovpDoc); return r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    if (b.dataset.ovpDel) { O.removeBudget(caseData, b.dataset.ovpDel); return done(); }
    if (b.dataset.ovpGo) {
      const row = wrap.querySelector(".ovp-add"), v = n => (row.querySelector(`[name="${n}"]`) || {}).value || "";
      done(O.addBudget(caseData, { kind: v("kind"), label: v("label"), amount: v("amount") }));
    }
  });
  await openDialog({ title: "Benefit overpayment", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
