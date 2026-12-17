// Function Module: Mortgage foreclosure (#852). The loan, the sale date, the loss mitigation application and its
// dates, letters to the servicer and drafts. Logic in foreclosure.js.
window.fclEsc = function fclEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the application cover letter ("application"), a notice of error ("error"), a request for information ("info") or a denial appeal ("appeal") */
window.draftForeclosureDoc = function draftForeclosureDoc(which = "application", lid = "") {
  const F = Foreclosure;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "application" ? ["Loss mitigation application cover letter", F.applicationCoverHtml(caseData, { name })]
    : which === "error" ? ["Notice of error to the mortgage servicer", F.noticeOfErrorHtml(caseData, lid, { name })]
    : which === "info" ? ["Request for information to the mortgage servicer", F.requestInfoHtml(caseData, lid, { name })]
    : which === "appeal" ? ["Appeal of loan modification denial", F.appealHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is application, error, info or appeal." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderForeclosure = function renderForeclosure(wrap) {
  const F = Foreclosure, e = fclEsc, t = F.read(caseData), d = F.dates(caseData);
  const val = k => (["amountBehind", "monthlyPayment"].includes(k) ? (t[k] ? (t[k] / 100).toFixed(2) : "") : t[k]);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "money" ? ' inputmode="decimal"' : ""} class="field-input" data-fcl="${k}" value="${e(val(k))}"></label>`;
  const dt = (label, v) => (v ? `<li><span>${label}</span> <strong>${e(v)}</strong></li>` : "");
  wrap.innerHTML = `
    <div class="fcl-grid">
      ${inp("servicer", "Servicer")}${inp("loanNumber", "Loan number")}${inp("address", "Property address")}
      <label>State <select class="field-input" data-fcl="state"><option value="">—</option>${Object.entries(F.STATES).map(([k, s]) => `<option value="${k}"${t.state === k ? " selected" : ""}>${e(s.name)}</option>`).join("")}</select></label>
      ${inp("monthlyPayment", "Monthly payment", "money")}${inp("amountBehind", "Amount behind", "money")}
      ${inp("firstMissedOn", "First missed payment", "date")}${inp("noticeOn", "Foreclosure notice dated", "date")}${inp("saleOn", "Sale date", "date")}${inp("servedOn", "Served with a lawsuit", "date")}</div>
    <h4>Application for help</h4>
    <div class="fcl-grid">
      ${inp("applicationSentOn", "Sent", "date")}${inp("ackOn", "Acknowledged", "date")}${inp("applicationCompleteOn", "Complete (per servicer)", "date")}
      <label>Decision <select class="field-input" data-fcl="decision"><option value="">—</option>${Object.entries(F.DECISIONS).map(([k, l]) => `<option value="${k}"${t.decision === k ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      ${inp("decisionOn", "Decision dated", "date")}${inp("appealedOn", "Appealed", "date")}${inp("counselorOn", "Housing counselor contacted", "date")}</div>
    <ul class="fcl-dates">${dt("Earliest first filing", d.firstFilingAfter)}${!t.applicationCompleteOn ? dt("Complete application by (to stop the sale)", d.protectedBy) : ""}${dt("Acknowledgment due", d.ackBy)}${dt("Decision due", d.decisionBy)}${dt("Appeal by", d.appealBy)}${dt("Answer the offer by", d.acceptBy)}${d.saleProtected ? '<li><strong>The sale is on hold while the complete application is decided.</strong></li>' : ""}</ul>
    <details class="fcl-options"><summary>Options to ask about</summary><ul>${F.OPTIONS.map(([n, x]) => `<li><strong>${e(n)}:</strong> ${e(x)}</li>`).join("")}</ul></details>
    <h4>Letters to the servicer</h4>
    <ul class="fcl-list">${t.letters.map(l => { const ld = F.letterDates(l); return `<li><span><strong>${l.kind === "error" ? "Notice of error" : "Request for information"}:</strong> ${e(l.about)}${l.sentOn ? ` · sent ${e(l.sentOn)} · answer due ${e(ld.answerBy)}` : ""}${l.answeredOn ? ` · answered ${e(l.answeredOn)}` : ""}</span>
      <span class="fcl-row-actions"><label class="fcl-mini">Sent <input type="date" class="field-input" data-fcl-letter="${e(l.id)}" data-field="sentOn" value="${e(l.sentOn)}"></label><label class="fcl-mini">Answered <input type="date" class="field-input" data-fcl-letter="${e(l.id)}" data-field="answeredOn" value="${e(l.answeredOn)}"></label>
      <button type="button" class="btn btn-sm" data-fcl-doc="${l.kind}" data-letter="${e(l.id)}">Draft</button><button type="button" class="btn btn-sm" data-fcl-remove="${e(l.id)}" aria-label="Remove ${e(l.about)}">Remove</button></span></li>`; }).join("") || '<li class="field-hint">None yet. A notice of error is for a mistake (a payment not credited, a wrong fee); a request for information is for records (payment history, who owns the loan).</li>'}</ul>
    <div class="fcl-add">
      <select class="field-input" data-new="kind" aria-label="Kind of letter">${Object.entries(F.LETTERS).map(([k, l]) => `<option value="${k}">${e(l.split(" (")[0])}</option>`).join("")}</select>
      <input class="field-input fcl-span" data-new="about" placeholder="The error, or what you're asking for" aria-label="What it's about">
      <button type="button" class="btn" data-fcl-add>Add letter</button></div>
    <div class="fcl-actions">
      <button type="button" class="btn btn-primary" data-fcl-doc="application">Draft: application cover letter</button>
      ${t.decision === "denied" ? '<button type="button" class="btn" data-fcl-doc="appeal">Draft: appeal the denial</button>' : ""}
    </div>
    <div class="fcl-warn">${F.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">Information, not legal advice.</p>`;
};

window.openForeclosure = async function openForeclosure() {
  const F = Foreclosure, wrap = document.createElement("div");
  wrap.className = "foreclosure";
  const draw = () => renderForeclosure(wrap);
  const done = r => { if (r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.fcl) done(F.set(caseData, { [x.dataset.fcl]: x.value }));
    else if (x.dataset.fclLetter) done(F.updateLetter(caseData, x.dataset.fclLetter, { [x.dataset.field]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.fclAdd !== undefined) { const f = {}; wrap.querySelectorAll(".fcl-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(F.addLetter(caseData, f)); }
    else if (b.dataset.fclRemove) done(F.removeLetter(caseData, b.dataset.fclRemove));
    else if (b.dataset.fclDoc) { const r = draftForeclosureDoc(b.dataset.fclDoc, b.dataset.letter || ""); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
  });
  await openDialog({ title: "Mortgage foreclosure", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
