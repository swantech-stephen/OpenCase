// Function Module: Scam or fraud loss (#845). Each payment and how it was sent, the windows that matter, the reports
// made, and drafts of a dispute, a wire recall request and a report summary. Logic in scam-loss.js.
window.scmEsc = function scmEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the bank or card dispute ("dispute"), wire recall request ("wire") or report summary ("summary") */
window.draftScamDoc = function draftScamDoc(which = "summary") {
  const S = ScamLoss;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "dispute" ? ["letter", "Dispute of fraudulent transactions", S.disputeHtml(caseData, { name })]
    : which === "wire" ? ["letter", "Wire recall request", S.wireRecallHtml(caseData, { name })]
    : which === "summary" ? ["brief", "Scam report summary", S.reportSummaryHtml(caseData)] : [];
  if (!title) return { error: "Document is dispute, wire or summary." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderScamLoss = function renderScamLoss(wrap) {
  const S = ScamLoss, e = scmEsc, t = S.read(caseData), tot = S.totals(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-scm="${k}" value="${e(t[k])}"></label>`;
  const methodOpts = `<option value="">How was it sent?</option>${Object.entries(S.METHODS).map(([k, m]) => `<option value="${k}">${e(m.label)}</option>`).join("")}`;
  wrap.innerHTML = `
    <p class="field-hint">Act today: call the bank or card issuer first, then report. Every hour can matter for wires and gift cards.</p>
    <div class="scm-grid">
      <label>What kind <select class="field-input" data-scm="kind"><option value="">—</option>${Object.entries(S.KINDS).map(([k, l]) => `<option value="${k}"${t.kind === k ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      ${inp("discoveredOn", "Found out on", "date")}${inp("ftcOn", "FTC report", "date")}${inp("ic3On", "IC3 report", "date")}
      ${inp("policeOn", "Police report", "date")}${inp("policeNumber", "Police report #")}${inp("platformOn", "Reported to the platform", "date")}</div>
    <label class="scm-wide">What happened <textarea class="field-input" data-scm="notes" rows="2" placeholder="Who contacted whom, names, numbers, websites, usernames">${e(t.notes)}</textarea></label>
    <h4>Payments</h4>
    <ul class="scm-pays">${t.payments.map(p => `<li><span><strong>${e(p.date)}</strong> · ${e(S.money(p.amount))} · ${e((S.METHODS[p.method] || {}).label || "")}${p.to ? ` to ${e(p.to)}` : ""}${p.unauthorized === "yes" ? " · <em>not authorized</em>" : ""}${p.disputedOn ? ` · disputed ${e(p.disputedOn)}` : ""}</span>
      <span class="scm-row-actions"><label class="scm-mini">Statement <input type="date" class="field-input" data-scm-pay="${e(p.id)}" data-field="statementOn" value="${e(p.statementOn)}" aria-label="Statement date for the ${e(p.date)} payment" title="Statement date"></label><label class="scm-mini">Disputed <input type="date" class="field-input" data-scm-pay="${e(p.id)}" data-field="disputedOn" value="${e(p.disputedOn)}" aria-label="Disputed on, for the ${e(p.date)} payment" title="Disputed on"></label><button type="button" class="btn btn-sm" data-scm-remove="${e(p.id)}" aria-label="Remove the ${e(p.date)} payment">Remove</button></span></li>`).join("") || '<li class="field-hint">No payments yet.</li>'}</ul>
    <div class="scm-add">
      <input type="date" class="field-input" data-new="date" aria-label="Payment date">
      <input class="field-input" data-new="amount" placeholder="Amount" inputmode="decimal" aria-label="Amount">
      <select class="field-input" data-new="method" aria-label="How it was sent">${methodOpts}</select>
      <select class="field-input" data-new="unauthorized" aria-label="Who sent it"><option value="">Who sent it?</option><option value="no">I sent it (tricked)</option><option value="yes">Someone else, from my account</option></select>
      <input class="field-input" data-new="to" placeholder="Sent to (name, bank, wallet)" aria-label="Sent to">
      <input class="field-input" data-new="ref" placeholder="Transaction or confirmation #" aria-label="Reference">
      <button type="button" class="btn" data-scm-add>Add payment</button></div>
    ${tot.count ? `<p class="scm-total">Lost <strong>${e(S.money(tot.lost))}</strong>${tot.recovered ? ` · recovered ${e(S.money(tot.recovered))}` : ""} · ${tot.count} payment${tot.count === 1 ? "" : "s"}</p>` : ""}
    <div class="scm-actions">
      <button type="button" class="btn btn-primary" data-scm-doc="dispute">Draft: dispute with the bank or card</button>
      <button type="button" class="btn" data-scm-doc="wire">Draft: wire recall</button>
      <button type="button" class="btn" data-scm-doc="summary">Draft: report summary</button>
      <button type="button" class="btn" data-scm-open="card">Card billing dispute…</button>
      <button type="button" class="btn" data-scm-open="id">Identity theft…</button>
    </div>
    <div class="scm-warn">${S.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">Information, not legal advice.</p>`;
};

window.openScamLoss = async function openScamLoss() {
  const S = ScamLoss, wrap = document.createElement("div");
  wrap.className = "scam-loss";
  const draw = () => renderScamLoss(wrap);
  const done = r => { if (r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.scm) done(S.set(caseData, { [x.dataset.scm]: x.value }));
    else if (x.dataset.scmPay) done(S.updatePayment(caseData, x.dataset.scmPay, { [x.dataset.field]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.scmAdd !== undefined) { const f = {}; wrap.querySelectorAll("[data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(S.addPayment(caseData, f)); }
    else if (b.dataset.scmRemove) done(S.removePayment(caseData, b.dataset.scmRemove));
    else if (b.dataset.scmOpen) { wrap.closest("dialog")?.close(); (b.dataset.scmOpen === "id" ? openIdentityTheft : openBillingDispute)?.(); }
    else if (b.dataset.scmDoc) { const r = draftScamDoc(b.dataset.scmDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
  });
  await openDialog({ title: "Scam or fraud loss", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
