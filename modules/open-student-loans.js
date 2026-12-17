// Function Module: Student loans (#836). Each loan, the garnishment and offset notices, options to ask about, and
// drafts of a garnishment hearing request, a records request, a private loan dispute and a summary. Logic in student-loans.js.
window.slnEsc = function slnEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the garnishment hearing request ("hearing"), records request ("records"), private loan dispute ("dispute") or summary ("summary") */
window.draftStudentLoanDoc = function draftStudentLoanDoc(which = "summary") {
  const S = StudentLoans;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "hearing" ? ["letter", "Request for a wage garnishment hearing", S.hearingRequestHtml(caseData, { name })]
    : which === "records" ? ["letter", "Request for student loan records", S.recordsRequestHtml(caseData, { name })]
    : which === "dispute" ? ["letter", "Private student loan dispute and validation request", S.privateDisputeHtml(caseData, { name })]
    : which === "summary" ? ["brief", "Student loans: where things stand", S.checklistHtml(caseData)] : [];
  if (!title) return { error: "Document is hearing, records, dispute or summary." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderStudentLoans = function renderStudentLoans(wrap) {
  const S = StudentLoans, e = slnEsc, t = S.read(caseData), tot = S.totals(caseData), d = S.dates(caseData);
  const opts = (o, v, blank = "—") => `<option value="">${blank}</option>${Object.entries(o).map(([k, l]) => `<option value="${k}"${v === k ? " selected" : ""}>${e(l)}</option>`).join("")}`;
  const inp = (k, label) => `<label>${label} <input type="date" class="field-input" data-sln="${k}" value="${e(t[k])}"></label>`;
  wrap.innerHTML = `
    <p class="field-hint">Federal and private loans follow different rules. Sign in at studentaid.gov to see every federal loan and its servicer.</p>
    <div class="sln-grid">
      <label>State <select class="field-input" data-sln="state">${opts(S.STATES, t.state)}</select></label>
      ${inp("awgNoticeOn", "Garnishment notice")}${inp("hearingAskedOn", "Hearing asked for")}${inp("offsetNoticeOn", "Tax offset notice")}
      ${inp("recordsAskedOn", "Records asked for")}${inp("suedOn", "Sued (served) on")}
      <label>Days to answer <input class="field-input" data-sln="answerDays" value="${t.answerDays || ""}" inputmode="numeric"></label></div>
    <h4>Loans</h4>
    <ul class="sln-loans">${t.loans.map(l => `<li data-id="${e(l.id)}"><span><strong>${e(l.servicer)}</strong> · ${e(S.KINDS[l.kind] || "type?")} · ${e(S.STATUS[l.status] || "status?")} · ${e(S.money(l.balance))}${l.lastPaidOn ? ` · last paid ${e(l.lastPaidOn)}` : ""}</span><button type="button" class="btn btn-sm" data-sln-remove="${e(l.id)}" aria-label="Remove ${e(l.servicer)}">Remove</button></li>`).join("") || '<li class="field-hint">No loans yet.</li>'}</ul>
    <div class="sln-add">
      <input class="field-input" data-new="servicer" placeholder="Servicer, lender or collector" aria-label="Servicer, lender or collector">
      <select class="field-input" data-new="kind" aria-label="Federal or private">${opts(S.KINDS, "", "Federal or private?")}</select>
      <select class="field-input" data-new="status" aria-label="Status">${opts(S.STATUS, "", "Status?")}</select>
      <input class="field-input" data-new="balance" placeholder="Balance" inputmode="decimal" aria-label="Balance">
      <input type="date" class="field-input" data-new="lastPaidOn" aria-label="Last paid">
      <button type="button" class="btn" data-sln-add>Add loan</button></div>
    ${t.loans.length ? `<p class="sln-total">Total <strong>${e(S.money(tot.total))}</strong> · federal ${e(S.money(tot.federal))} · private ${e(S.money(tot.private))}${d.hearingBy && !t.hearingAskedOn ? ` · hearing request by <strong>${e(d.hearingBy)}</strong>` : ""}</p>` : ""}
    <h4>Options to ask about</h4>
    <div class="sln-options">${Object.entries(S.OPTIONS).map(([k, o]) => `<label title="${e(o.text)}"><input type="checkbox" data-sln-opt="${k}"${t.options.includes(k) ? " checked" : ""}> ${e(o.label)}</label>`).join("")}</div>
    <div class="sln-actions">
      <button type="button" class="btn btn-primary" data-sln-doc="summary">Draft: where things stand</button>
      <button type="button" class="btn" data-sln-doc="hearing">Draft: garnishment hearing request</button>
      <button type="button" class="btn" data-sln-doc="records">Draft: records request</button>
      <button type="button" class="btn" data-sln-doc="dispute">Draft: private loan dispute</button>
      <button type="button" class="btn" data-sln-open="collectors">Debt collector letters…</button>
      <button type="button" class="btn" data-sln-open="sued">Sued over a debt…</button>
    </div>
    <div class="sln-warn">${S.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">Programs and plans change; studentaid.gov and the servicer decide eligibility. Information, not legal advice.</p>`;
};

window.openStudentLoans = async function openStudentLoans() {
  const S = StudentLoans, wrap = document.createElement("div");
  wrap.className = "student-loans";
  const draw = () => renderStudentLoans(wrap);
  const done = r => { if (r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.sln) done(S.set(caseData, { [x.dataset.sln]: x.value }));
    else if (x.dataset.slnOpt) done(S.toggleOption(caseData, x.dataset.slnOpt, x.checked));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.slnAdd !== undefined) {
      const f = {}; wrap.querySelectorAll("[data-new]").forEach(i => { f[i.dataset.new] = i.value; });
      done(S.addLoan(caseData, f));
    } else if (b.dataset.slnRemove) done(S.removeLoan(caseData, b.dataset.slnRemove));
    else if (b.dataset.slnOpen) { wrap.closest("dialog")?.close(); (b.dataset.slnOpen === "sued" ? openDebtDefense : openDebtCollectors)?.(); }
    else if (b.dataset.slnDoc) { const r = draftStudentLoanDoc(b.dataset.slnDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
  });
  await openDialog({ title: "Student loans", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
