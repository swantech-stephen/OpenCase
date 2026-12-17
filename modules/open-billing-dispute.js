// Function Module: Card billing errors and chargebacks (#806). A tab per charge, the merchant contacts, the
// 60-day notice and the issuer's dates, and letters. Logic in billing-dispute.js.
window.bdEsc = function bdEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the merchant letter (which = "merchant") or the billing-error notice ("notice"); returns { title } or { error } */
window.draftBillingLetter = function draftBillingLetter(id, which = "notice") {
  const c = BillingDispute.find(caseData, id);
  if (!c) return { error: `No charge ${id}.` };
  const me = getDocumentContext().activeParty || "";
  const [title, html] = which === "merchant" ? [`Refund request: ${c.merchant}`, BillingDispute.merchantHtml(c, { me })] : which === "notice" ? [`Billing error notice: ${c.merchant}`, BillingDispute.noticeHtml(c, { me })] : [];
  if (!title) return { error: "Letter is merchant or notice." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderBillingDispute = function renderBillingDispute(wrap, view) {
  const B = BillingDispute, e = bdEsc, all = B.list(caseData);
  if (!view.id || !B.find(caseData, view.id)) view.id = all[0] ? all[0].id : "";
  const c = B.find(caseData, view.id), s = c ? B.status(c) : null;
  const f = (k, label, attrs = "") => `<label>${e(label)} <input class="field-input" data-bd="${k}" value="${e(k === "amount" ? (c.amount / 100).toFixed(2) : c[k] || "")}" ${attrs}></label>`;
  const sel = (k, label, obj) => `<label>${e(label)} <select class="field-input" data-bd="${k}">${Object.entries(obj).map(([v, l]) => `<option value="${v}"${c[k] === v ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <p class="field-hint">For a charge that never arrived, wasn't as described or wasn't yours: try the merchant, then send a written notice to the card issuer within 60 days of the statement that first showed it.</p>
    <div class="bd-tabs" role="tablist">${all.map(x => `<button type="button" role="tab" class="btn btn-small${x.id === view.id ? " is-active" : ""}" aria-selected="${x.id === view.id}" data-bd-pick="${e(x.id)}">${e(x.merchant)} ${e(B.money(x.amount))}</button>`).join("")}</div>
    <div class="bd-grid bd-add">
      <label>Merchant <input class="field-input" data-bd-new="merchant"></label>
      <label>Amount <input class="field-input" inputmode="decimal" data-bd-new="amount"></label>
      <button type="button" class="btn" data-bd-add>Add charge</button>
    </div>
    ${c ? `
    <div class="bd-grid">
      ${sel("account", "Paid with", B.ACCOUNTS)}${sel("reason", "What's wrong", B.REASONS)}${f("amount", "Amount", 'inputmode="decimal"')}${f("chargedOn", "Charged on", 'type="date"')}
      ${f("statementOn", "Statement that first showed it", 'type="date"')}${f("issuer", "Card issuer or bank")}${f("last4", "Last 4 digits", 'inputmode="numeric" maxlength="4"')}
      ${c.account === "debit" && c.reason === "unauthorized" ? f("lostOn", "Learned the card was lost or stolen", 'type="date"') : ""}
      ${f("noticeSentOn", "Notice sent", 'type="date"')}${c.account === "debit" ? f("provisionalCreditOn", "Provisional credit", 'type="date"') : ""}${f("resolvedOn", "Resolved", 'type="date"')}${f("outcome", "Result")}
      <label class="bd-wide">Issuer's billing-error address <input class="field-input" data-bd="issuerAddress" value="${e(c.issuerAddress || "")}"></label>
      <label class="bd-wide">What happened <textarea class="field-input" rows="2" data-bd="what">${e(c.what || "")}</textarea></label>
    </div>
    <p class="bd-status">${s.noticeDue ? `Notice due by <strong>${e(s.noticeDue)}</strong>` : "Enter the statement date for the notice deadline"}${s.ackBy ? ` · acknowledgment by ${e(s.ackBy)}` : ""}${s.investigateBy ? ` · investigation by ${e(s.investigateBy)}` : ""}${s.resolveBy ? ` · resolved by <strong>${e(s.resolveBy)}</strong>` : ""} <span class="field-hint">(${e(s.rule)})</span></p>
    ${s.liability ? `<p class="field-hint">${e(s.liability)}</p>` : ""}
    <h3 class="bd-h">Contacts with the merchant</h3>
    <ul class="bd-list">${(c.contacts || []).map(x => `<li>${e(x.on)} · ${e(x.how)}${x.who ? ` · ${e(x.who)}` : ""}${x.result ? ` · ${e(x.result)}` : ""}</li>`).join("") || `<li class="field-hint">None yet.</li>`}</ul>
    <div class="bd-grid bd-add">
      <label>Date <input type="date" class="field-input" data-bd-c="on"></label>
      <label>How <select class="field-input" data-bd-c="how"><option>phone</option><option>email</option><option>chat</option><option>letter</option><option>in person</option></select></label>
      <label>Who <input class="field-input" data-bd-c="who"></label>
      <label class="bd-wide">What they said <input class="field-input" data-bd-c="result"></label>
      <button type="button" class="btn" data-bd-contact>Add contact</button>
    </div>
    <div class="bd-actions">
      <button type="button" class="btn" data-bd-letter="merchant">Draft: refund request to the merchant</button>
      <button type="button" class="btn btn-primary" data-bd-letter="notice">Draft: billing error notice</button>
      <button type="button" class="btn btn-small" data-bd-remove>Remove this charge</button>
    </div>` : ""}
    <div class="bd-warn">${B.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <p class="field-hint">Information, not legal advice.</p>`;
};

window.openBillingDispute = async function openBillingDispute() {
  const wrap = document.createElement("div");
  wrap.className = "billing-dispute";
  const view = {};
  const draw = () => renderBillingDispute(wrap, view);
  draw();
  const B = BillingDispute;
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  const val = q => (wrap.querySelector(q) || {}).value || "";
  wrap.addEventListener("change", ev => { const t = ev.target; if (t.dataset.bd) done(B.update(caseData, view.id, { [t.dataset.bd]: t.value })); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.bdPick) { view.id = b.dataset.bdPick; draw(); }
    else if (b.hasAttribute("data-bd-add")) { const r = B.add(caseData, { merchant: val('[data-bd-new="merchant"]'), amount: val('[data-bd-new="amount"]') }); if (r.charge) view.id = r.charge.id; done(r); }
    else if (b.hasAttribute("data-bd-contact")) done(B.addContact(caseData, view.id, { on: val('[data-bd-c="on"]'), how: val('[data-bd-c="how"]'), who: val('[data-bd-c="who"]'), result: val('[data-bd-c="result"]') }));
    else if (b.hasAttribute("data-bd-remove")) { if (confirm("Remove this charge?")) { B.remove(caseData, view.id); view.id = ""; done(); } }
    else if (b.dataset.bdLetter) { const r = draftBillingLetter(view.id, b.dataset.bdLetter); if (r.error) return notify(r.error, "error"); notify(`Drafted "${r.title}".`, "success"); }
  });
  await openDialog({ title: "Card billing dispute", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
