// Function Module: Sued over a debt (#775). The facts of the debt, who has to prove what, the time limit, the amount,
// defenses to consider, and the dispute letter and discovery requests. Logic in debt-defense.js.
window.debtEsc = function debtEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.debtLaw = function debtLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) || ""; };

/** Drafts "dispute" (a letter), "requests" (requests for production) or "defenses" (for the answer); returns { title } or { error } */
window.draftDebtDefense = function draftDebtDefense(which = "dispute") {
  const d = DebtDefense.read(caseData);
  if (!d.plaintiff && !d.originalCreditor) return { error: "Add who sued you or the original creditor first." };
  const ctx = getDocumentContext();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">${b}</div>`;
  let title, type, html;
  if (which === "defenses") {
    title = "Defenses for My Answer (debt case)"; type = "answer";
    html = wrap(DebtDefense.defensesHtml(caseData, { law: debtLaw() }));
  } else if (which === "requests") {
    const chrome = courtDocumentChrome(), heading = "REQUESTS FOR PRODUCTION OF DOCUMENTS ABOUT THE ACCOUNT";
    title = "Requests for Production: the Account"; type = "discovery-request";
    html = `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${DebtDefense.requestsHtml(caseData)}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}</div>`;
  } else {
    title = "Debt Dispute Letter"; type = "letter";
    html = wrap(DebtDefense.disputeHtml(caseData, { name: ctx.activeParty || "" }));
  }
  createDraft(type, title, html);
  saveCaseState();
  return { title };
};

window.renderDebtDefense = function renderDebtDefense(wrap) {
  const DD = DebtDefense, e = debtEsc, law = debtLaw(), d = DD.read(caseData), money = DD.money;
  const t = DD.timeLimit(caseData, { law }), a = DD.amount(caseData), s = DD.standing(caseData), check = DD.checklist(caseData, { law });
  const amt = k => (d[k] ? (d[k] / 100).toFixed(2) : "");
  const verdict = { late: "Appears filed after the time limit", maybe: "May be after the time limit, depending on which applies", "in-time": "Appears within the time limit" }[t.verdict] || "";
  wrap.innerHTML = `
    <p class="field-hint">Debt suits usually turn on three things: can they show they own this account, was the suit filed in time, and is the amount right.</p>
    <div class="debt-grid">
      <label>Who sued you <input class="field-input" data-debt="plaintiff" value="${e(d.plaintiff || "")}"></label>
      <label>Original creditor <input class="field-input" data-debt="originalCreditor" value="${e(d.originalCreditor || "")}"></label>
      <label>Account (last 4) <input class="field-input" data-debt="account" inputmode="numeric" value="${e(d.account || "")}"></label>
      <label>Kind of debt <select class="field-input" data-debt="kind"><option value="">Choose</option>${Object.entries(DD.KINDS).map(([k, v]) => `<option value="${k}"${d.kind === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      <label class="debt-check"><input type="checkbox" data-debt="buyer"${d.buyer ? " checked" : ""}> They bought the debt (not the original creditor)</label>
      <label>Last payment <input type="date" class="field-input" data-debt="lastPaymentOn" value="${e(d.lastPaymentOn || "")}"></label>
      <label>Charged off <input type="date" class="field-input" data-debt="chargeOffOn" value="${e(d.chargeOffOn || "")}"></label>
      <label>Suit filed <input type="date" class="field-input" data-debt="suedOn" value="${e(d.suedOn || "")}"></label>
      <label>Their first notice <input type="date" class="field-input" data-debt="firstNoticeOn" value="${e(d.firstNoticeOn || "")}"></label>
      <label>Dispute sent <input type="date" class="field-input" data-debt="disputeSentOn" value="${e(d.disputeSentOn || "")}"></label>
    </div>
    <h3 class="debt-h">Time limit</h3>
    <p>${t.known ? (t.from ? `${t.years[0] === t.years[1] ? `${t.years[0]} years` : `${t.years[0]} to ${t.years[1]} years`} from ${e(new Date(`${t.from}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }))} (${e(t.cite)})${verdict ? `: <strong class="debt-${e(t.verdict)}">${e(verdict)}</strong>` : ""}` : "Add the last payment or charge-off date.") : "Not known for this court: check your state's law."}</p>
    <h3 class="debt-h">Amount</h3>
    <div class="debt-grid">
      <label>Claimed <input class="field-input" data-debt="claimed" inputmode="decimal" value="${amt("claimed")}" placeholder="$0.00"></label>
      <label>Principal <input class="field-input" data-debt="principal" inputmode="decimal" value="${amt("principal")}"></label>
      <label>Interest <input class="field-input" data-debt="interest" inputmode="decimal" value="${amt("interest")}"></label>
      <label>Fees <input class="field-input" data-debt="fees" inputmode="decimal" value="${amt("fees")}"></label>
    </div>
    ${a.itemized && !a.matches ? `<p class="debt-late">The parts add to ${e(money(a.parts))}, not ${e(money(a.claimed))}.</p>` : ""}
    <h3 class="debt-h">Papers they've shown (${s.have.length} of ${s.have.length + s.missing.length})</h3>
    <div class="debt-papers">${Object.entries(DD.PAPERS).filter(([k]) => d.buyer || !["billOfSale", "assignmentListsAccount", "eachTransfer"].includes(k)).map(([k, v]) => `<label class="debt-check"><input type="checkbox" data-debt-paper="${k}"${d.papers[k] ? " checked" : ""}> ${e(v)}</label>`).join("")}</div>
    <h3 class="debt-h">Defenses to consider</h3>
    ${DD.defenses(caseData, { law }).map(x => `<p class="debt-def"><strong>${e(x.name)}</strong>: ${e(x.why)}</p>`).join("") || `<p class="muted">Fill in the facts above to see which may fit.</p>`}
    <h3 class="debt-h">Steps (${check.filter(c => c.done).length} of ${check.length})</h3>
    <ul class="debt-steps">${check.map(c => `<li class="${c.done ? "is-done" : ""}">${c.done ? "✓" : "○"} ${e(c.text)}</li>`).join("")}</ul>
    <div class="debt-warn">${DD.warnings(caseData, { law }).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <div class="debt-actions">
      <button type="button" class="btn btn-primary" data-debt-draft="dispute">Draft the dispute letter</button>
      <button type="button" class="btn" data-debt-draft="requests">Draft requests for their papers</button>
      <button type="button" class="btn" data-debt-draft="defenses">Draft defenses for my answer</button>
    </div>
    <p class="field-hint">Time limits and rules change and differ by state. This is information, not legal advice; a legal aid office can help for free.</p>`;
};

window.openDebtDefense = async function openDebtDefense() {
  const wrap = document.createElement("div");
  wrap.className = "debt-defense";
  const draw = () => renderDebtDefense(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    let r;
    if (t.dataset.debt) r = DebtDefense.set(caseData, { [t.dataset.debt]: t.type === "checkbox" ? t.checked : t.value });
    else if (t.dataset.debtPaper) r = DebtDefense.set(caseData, { papers: { [t.dataset.debtPaper]: t.checked } });
    else return;
    if (r.error) return notify(r.error, "error");
    saveCaseState(); draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.debtDraft) {
      const r = draftDebtDefense(b.dataset.debtDraft);
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}".`, "success");
      draw();
    }
  });
  await openDialog({ title: "Sued over a debt", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
