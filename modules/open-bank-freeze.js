// Function Module: Bank froze or closed my account (#924). The account, the cause, payments that bounced, where to
// complain, and drafts. Logic in bank-freeze.js.
window.bfzEsc = function bfzEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the demand to release the money ("release") or the regulator complaint summary ("complaint") */
window.draftBankFreezeDoc = function draftBankFreezeDoc(which = "release") {
  const B = BankFreeze;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "release" ? ["Demand to release my account funds", B.releaseHtml(caseData, { name })]
    : which === "complaint" ? ["Complaint summary: account frozen or closed", B.complaintHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is release or complaint." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderBankFreeze = function renderBankFreeze(wrap) {
  const B = BankFreeze, e = bfzEsc, t = B.read(caseData), T = B.totals(caseData), R = B.regulators(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-bfz="${k}" value="${e(type === "num" ? (t[k] ? (t[k] / 100).toFixed(2) : "") : t[k])}"></label>`;
  const sel = (k, label, list) => `<label>${label} <select class="field-input" data-bfz="${k}">${Object.entries(list).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="bfz-first">The account</h4>
    <div class="bfz-grid">${inp("bank", "Bank or credit union")}${sel("kind", "Kind", B.KINDS)}${sel("charter", "Charter", B.CHARTERS)}${inp("account", "Account (last 4)")}${inp("state", "State (two letters)")}
      ${sel("action", "What they did", B.ACTIONS)}${inp("frozenOn", "When", "date")}${inp("balance", "Money held ($)", "num")}${sel("cause", "Why, as far as I know", B.CAUSES)}${inp("reasonGiven", "Reason they gave (their words)")}
      ${inp("reasonAskedOn", "I asked for the reason", "date")}${inp("releaseAskedOn", "I asked for my money", "date")}${inp("complaintOn", "Complaint filed", "date")}
      <label class="bfz-check"><input type="checkbox" data-bfz="benefits"${t.benefits ? " checked" : ""}> Social Security, SSI, VA or other federal benefits are deposited here</label></div>
    <div class="bfz-info"><div class="bfz-reg"><strong>Where to complain</strong><ul>${R.map(r => `<li>${e(r.name)} <span class="bfz-where">${e(r.where)}</span></li>`).join("")}</ul></div></div>
    <h4>Payments that bounced</h4>
    ${t.bounced.length ? `<ul class="bfz-list">${t.bounced.map(x => `<li><span>${e(x.date)} · ${e(x.payee)}${x.amount ? ` · ${e(B.money(x.amount))}` : ""}${x.fee ? ` · fee ${e(B.money(x.fee))}` : ""}</span><button type="button" class="btn btn-sm" data-bfz-remove="${e(x.id)}" aria-label="Remove ${e(x.payee)}">Remove</button></li>`).join("")}</ul><p class="bfz-total">Fees so far <strong>${e(B.money(T.fees))}</strong></p>` : ""}
    <div class="bfz-add">
      <input type="date" class="field-input" data-new="date" aria-label="Bounced on">
      <input class="field-input" data-new="payee" placeholder="Rent, car payment" aria-label="Payment to">
      <input class="field-input" data-new="amount" inputmode="decimal" placeholder="Amount ($)" aria-label="Payment amount">
      <input class="field-input" data-new="fee" inputmode="decimal" placeholder="Fee charged ($)" aria-label="Fee charged">
      <button type="button" class="btn" data-bfz-add>Add bounced payment</button></div>
    <div class="bfz-actions">
      <button type="button" class="btn btn-primary" data-bfz-doc="release">Draft: ask for my money</button>
      <button type="button" class="btn" data-bfz-doc="complaint">Draft: regulator complaint summary</button></div>
    <div class="bfz-links">
      <button type="button" class="btn-link" data-bfz-open="garnish">My money was garnished</button>
      <button type="button" class="btn-link" data-bfz-open="screening">ChexSystems report errors</button>
      <button type="button" class="btn-link" data-bfz-open="scam">Scam or fraud loss</button></div>
    <div class="bfz-warn">${B.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openBankFreeze = async function openBankFreeze() {
  const B = BankFreeze, wrap = document.createElement("div");
  wrap.className = "bank-freeze";
  const draw = () => renderBankFreeze(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    const fresh = document.createElement("div"); renderBankFreeze(fresh);
    ["bfz-info", "bfz-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.dataset.bfz && x.tagName === "INPUT" && x.type !== "checkbox" && x.type !== "date") B.set(caseData, { [x.dataset.bfz]: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.bfz) done(B.set(caseData, { [x.dataset.bfz]: x.type === "checkbox" ? x.checked : x.value }), x.tagName !== "INPUT" || x.type === "checkbox");
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("bfzAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".bfz-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(B.addBounced(caseData, f)); }
    else if (b.dataset.bfzRemove) done(B.removeBounced(caseData, b.dataset.bfzRemove));
    else if (b.dataset.bfzDoc) { const r = draftBankFreezeDoc(b.dataset.bfzDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.bfzOpen) { wrap.closest("dialog")?.close(); ({ garnish: () => openGarnishmentExemptions?.(), screening: () => openScreeningReport?.(), scam: () => openScamLoss?.() })[b.dataset.bfzOpen]?.(); }
  });
  await openDialog({ title: "Bank froze or closed my account", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
