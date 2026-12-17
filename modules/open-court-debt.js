// Function Module: Court fines and fees (#830). Each case owed, payments, what happens if unpaid, the ability-to-pay
// numbers from Fee waiver, and drafts of a request, an ability-to-pay statement and a license reinstatement letter.
// Logic in court-debt.js.
window.cdbEsc = function cdbEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the request ("request", with ask plan|service|reduced), the statement ("statement") or the license letter ("license") */
window.draftCourtDebtDoc = function draftCourtDebtDoc(which = "request", { id = "", ask = "plan" } = {}) {
  const D = CourtDebt;
  if (!D.read(caseData).cases.length) return { error: "Add a case you owe on first." };
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "request" ? ["motion", ask === "service" ? "Request for community service" : ask === "reduced" ? "Request to reduce fines and fees" : "Request for a payment plan", D.requestHtml(caseData, { id, ask, name })]
    : which === "statement" ? ["brief", "Ability-to-pay statement", D.statementHtml(caseData)]
    : which === "license" ? ["letter", "Request to lift license suspension", D.reinstatementHtml(caseData, { id, name })] : [];
  if (!title) return { error: "Document is request, statement or license." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderCourtDebt = function renderCourtDebt(wrap) {
  const D = CourtDebt, e = cdbEsc, b = D.balances(caseData), fin = D.finances(caseData);
  const opts = (map, v) => Object.entries(map).map(([k, l]) => `<option value="${k}"${v === k ? " selected" : ""}>${e(l)}</option>`).join("");
  wrap.innerHTML = `
    <p class="field-hint">If you can't pay a fine or court fee, ask the court before it's due. Many courts offer a payment plan, community service or a reduction.</p>
    <h3 class="cdb-h">What you owe</h3>
    <ul class="cdb-list">${b.rows.map(r => `<li class="cdb-item" data-cdb-case="${e(r.id)}">
      <div class="cdb-line"><span><strong>${e(r.court || "")}</strong>${r.caseNumber ? ` no. ${e(r.caseNumber)}` : ""} <span class="cdb-meta">${r.kind ? `${e(D.KINDS[r.kind])} · ` : ""}owed ${e(D.money(r.owed))}${r.paid ? ` · paid ${e(D.money(r.paid))}` : ""} · <strong>left ${e(D.money(r.left))}</strong></span></span><button type="button" class="btn btn-small" data-cdb-del="cases:${e(r.id)}">Remove</button></div>
      <div class="cdb-row"><label>Due <input type="date" class="field-input" data-cdb-f="dueOn" value="${e(r.dueOn)}"></label><label>Hearing <input type="date" class="field-input" data-cdb-f="hearingOn" value="${e(r.hearingOn)}"></label>
        <label>If unpaid <select class="field-input" data-cdb-f="consequence"><option value="">—</option>${opts(D.CONSEQUENCES, r.consequence)}</select></label>
        <label>Asked court on <input type="date" class="field-input" data-cdb-f="askedOn" value="${e(r.askedOn)}"></label><label>Result <select class="field-input" data-cdb-f="result">${opts(D.RESULTS, r.result)}</select></label></div></li>`).join("") || '<li class="field-hint">None yet.</li>'}</ul>
    <div class="cdb-add" data-cdb-add="case"><input class="field-input" name="court" placeholder="Court"><input class="field-input" name="caseNumber" placeholder="Case or ticket no."><select class="field-input" name="kind"><option value="">Kind…</option>${opts(D.KINDS, "")}</select><input class="field-input" name="owed" placeholder="Amount owed" inputmode="decimal"><input type="date" class="field-input" name="dueOn" title="Due date"><button type="button" class="btn" data-cdb-go="case">Add</button></div>
    ${b.rows.length ? `<h3 class="cdb-h">Payments made</h3>
    <ul class="cdb-list">${D.read(caseData).payments.map(p => `<li class="cdb-item cdb-line"><span>${e(p.on)} <span class="cdb-meta">${e(D.money(p.amount))} · ${e((b.rows.find(r => r.id === p.caseId) || {}).caseNumber || (b.rows.find(r => r.id === p.caseId) || {}).court || "")}</span></span><button type="button" class="btn btn-small" data-cdb-del="payments:${e(p.id)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet.</li>'}</ul>
    <div class="cdb-add" data-cdb-add="payment"><select class="field-input" name="caseId">${b.rows.map(r => `<option value="${e(r.id)}">${e(r.caseNumber || r.court)}</option>`).join("")}</select><input type="date" class="field-input" name="on" title="Payment date"><input class="field-input" name="amount" placeholder="Amount" inputmode="decimal"><button type="button" class="btn" data-cdb-go="payment">Add</button></div>
    <p class="cdb-total">Owed ${e(D.money(b.owed))} · paid ${e(D.money(b.paid))} · <strong>left ${e(D.money(b.left))}</strong></p>` : ""}
    <h3 class="cdb-h">Ability to pay</h3>
    <p>${fin ? `Household of ${fin.household}: income ${e(D.money(fin.income))}, expenses ${e(D.money(fin.expenses))} a month${fin.benefits.length ? `; receives ${e(fin.benefits.join(", "))}` : ""}.` : "Not entered yet."} <button type="button" class="btn btn-small" data-cdb-fee>${fin ? "Change" : "Enter"} income and expenses</button></p>
    <div class="cdb-actions">
      <label>Ask for <select class="field-input" data-cdb-ask><option value="plan">Payment plan</option><option value="service">Community service</option><option value="reduced">Reduction or waiver</option></select></label>
      <button type="button" class="btn btn-primary" data-cdb-doc="request">Draft: request</button>
      <button type="button" class="btn" data-cdb-doc="statement">Draft: ability-to-pay statement</button>
      <button type="button" class="btn" data-cdb-doc="license">Draft: lift license suspension</button>
    </div>
    <div class="cdb-warn">${D.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">Use the court's own form if it has one. Information, not legal advice.</p>`;
};

window.openCourtDebt = async function openCourtDebt() {
  const D = CourtDebt, wrap = document.createElement("div");
  wrap.className = "court-debt";
  const draw = () => renderCourtDebt(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => {
    const x = ev.target, li = x.closest("[data-cdb-case]");
    if (x.dataset.cdbF && li) done(D.updateCase(caseData, li.dataset.cdbCase, { [x.dataset.cdbF]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-cdb-fee")) { wrap.closest("dialog")?.close(); return openFeeWaiver(); }
    if (b.dataset.cdbDoc) { const r = draftCourtDebtDoc(b.dataset.cdbDoc, { ask: wrap.querySelector("[data-cdb-ask]").value }); return r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    if (b.dataset.cdbDel) { const [list, id] = b.dataset.cdbDel.split(":"); D.remove(caseData, list, id); return done(); }
    if (b.dataset.cdbGo) {
      const row = wrap.querySelector(`[data-cdb-add="${b.dataset.cdbGo}"]`), v = n => (row.querySelector(`[name="${n}"]`) || {}).value || "";
      done(b.dataset.cdbGo === "case" ? D.addCase(caseData, { court: v("court"), caseNumber: v("caseNumber"), kind: v("kind"), owed: v("owed"), dueOn: v("dueOn") })
        : D.addPayment(caseData, { caseId: v("caseId"), on: v("on"), amount: v("amount") }));
    }
  });
  await openDialog({ title: "Court fines and fees", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
