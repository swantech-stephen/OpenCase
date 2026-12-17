// Function Module: Payday or title loan (#930). The loan, its APR, stopping the bank pulls, a log of payments and
// bounced pulls, and drafts. Logic in payday-loan.js.
window.pdlEsc = function pdlEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the revocation to the lender ("revoke"), stop-payment to the bank ("stop"), payment plan request ("plan") or complaint ("complaint") */
window.draftPaydayLoanDoc = function draftPaydayLoanDoc(which = "revoke") {
  const P = PaydayLoan;
  const name = getDocumentContext?.().activeParty?.name || "";
  const docs = {
    revoke: ["Revocation of permission to withdraw from my account", P.revokeHtml],
    stop: ["Stop-payment request to my bank", P.stopHtml],
    plan: ["Request for an extended payment plan", P.planHtml],
    complaint: ["Complaint summary: payday or title loan", P.complaintHtml]
  };
  if (!docs[which]) return { error: "Document is revoke, stop, plan or complaint." };
  const [title, fn] = docs[which];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name })}</div>`);
  saveCaseState();
  return { title };
};

window.renderPaydayLoan = function renderPaydayLoan(wrap) {
  const P = PaydayLoan, e = pdlEsc, t = P.read(caseData), T = P.totals(caseData), A = P.apr(caseData), S = P.stopBy(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : type === "int" ? ' inputmode="numeric"' : ""} class="field-input" data-pdl="${k}" value="${e(type === "num" ? (t[k] ? (t[k] / 100).toFixed(2) : "") : type === "int" ? (t[k] || "") : t[k])}"></label>`;
  const sel = (k, label, list) => `<label>${label} <select class="field-input" data-pdl="${k}">${Object.entries(list).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const chk = (k, label) => `<label class="pdl-check"><input type="checkbox" data-pdl="${k}"${t[k] ? " checked" : ""}> ${label}</label>`;
  wrap.innerHTML = `
    <h4 class="pdl-first">The loan</h4>
    <div class="pdl-grid">${inp("lender", "Lender")}${sel("kind", "Kind", P.KINDS)}${inp("state", "My state (two letters)")}${sel("licensed", "Licensed in my state?", P.LICENSED)}
      ${inp("amount", "Borrowed ($)", "num")}${inp("fee", "Fee each term ($)", "num")}${inp("termDays", "Days until due", "int")}${inp("rollovers", "Times rolled over", "int")}${inp("takenOn", "Taken on", "date")}
      ${chk("online", "Online lender")}${chk("military", "I'm on active duty, or a dependent of someone who is")}</div>
    <div class="pdl-info">${A ? `<p class="pdl-apr">About <strong>${A}%</strong> a year (APR)</p>` : ""}
      <p class="pdl-sums">Fees so far <strong>${e(P.money(T.fees))}</strong> · Paid <strong>${e(P.money(T.paid))}</strong> · Toward what I borrowed <strong>${e(P.money(T.towardPrincipal))}</strong></p>
      ${S ? `<p class="pdl-due">Tell the bank by <strong>${e(S)}</strong> to stop the pull on ${e(t.nextPullOn)}</p>` : ""}</div>
    <h4>Stop the bank pulls</h4>
    <div class="pdl-grid">${inp("bank", "My bank or credit union")}${inp("account", "Account (last 4)")}${inp("nextPullOn", "Next pull scheduled", "date")}${inp("revokedOn", "I revoked permission with the lender", "date")}${inp("stopPaymentOn", "Stop-payment given to the bank", "date")}${inp("complaintOn", "Complaint filed", "date")}</div>
    <h4>Payments, fees and bounced pulls</h4>
    ${t.log.length ? `<ul class="pdl-list">${t.log.map(x => `<li><span>${e(x.date)} · ${e(P.TYPES[x.type])}${x.amount ? ` · ${e(P.money(x.amount))}` : ""}${x.note ? ` · ${e(x.note)}` : ""}</span><button type="button" class="btn btn-sm" data-pdl-remove="${e(x.id)}" aria-label="Remove the ${e(x.date)} entry">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="pdl-add">
      <input type="date" class="field-input" data-new="date" aria-label="Entry date">
      <select class="field-input" data-new="type" aria-label="Entry type">${Object.entries(P.TYPES).map(([v, l]) => `<option value="${v}">${e(l)}</option>`).join("")}</select>
      <input class="field-input" data-new="amount" inputmode="decimal" placeholder="Amount ($)" aria-label="Entry amount">
      <input class="field-input" data-new="note" placeholder="Note" aria-label="Entry note">
      <button type="button" class="btn" data-pdl-add>Add to log</button></div>
    <div class="pdl-actions">
      <button type="button" class="btn btn-primary" data-pdl-doc="revoke">Draft: revoke permission (lender)</button>
      <button type="button" class="btn" data-pdl-doc="stop">Draft: stop payment (bank)</button>
      <button type="button" class="btn" data-pdl-doc="plan">Draft: ask for a payment plan</button>
      <button type="button" class="btn" data-pdl-doc="complaint">Draft: complaint summary</button></div>
    <div class="pdl-links">
      ${t.kind === "title" ? '<button type="button" class="btn-link" data-pdl-open="repo">Car repossession</button>' : ""}
      <button type="button" class="btn-link" data-pdl-open="collectors">Debt collector letters</button>
      <button type="button" class="btn-link" data-pdl-open="sued">Sued over a debt</button>
      ${t.military ? '<button type="button" class="btn-link" data-pdl-open="scra">Servicemember protections (SCRA)</button>' : ""}</div>
    <div class="pdl-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openPaydayLoan = async function openPaydayLoan() {
  const P = PaydayLoan, wrap = document.createElement("div");
  wrap.className = "payday-loan";
  const draw = () => renderPaydayLoan(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    const fresh = document.createElement("div"); renderPaydayLoan(fresh);
    ["pdl-info", "pdl-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.dataset.pdl && x.tagName === "INPUT" && x.type !== "checkbox" && x.type !== "date") P.set(caseData, { [x.dataset.pdl]: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.pdl) done(P.set(caseData, { [x.dataset.pdl]: x.type === "checkbox" ? x.checked : x.value }), x.tagName !== "INPUT" || x.type === "checkbox");
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("pdlAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".pdl-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(P.addEntry(caseData, f)); }
    else if (b.dataset.pdlRemove) done(P.removeEntry(caseData, b.dataset.pdlRemove));
    else if (b.dataset.pdlDoc) { const r = draftPaydayLoanDoc(b.dataset.pdlDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.pdlOpen) { wrap.closest("dialog")?.close(); ({ repo: () => openRepossession?.(), collectors: () => openDebtCollectors?.(), sued: () => openDebtDefense?.(), scra: () => openScra?.() })[b.dataset.pdlOpen]?.(); }
  });
  await openDialog({ title: "Payday or title loan", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
