// Settlement agreement (#523): write the agreement from plain terms, or check the one they sent.
// The logic is in settlement-agreement.js; the dates go to the End the case checklist (end-case.js).
const saEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** The saved terms, or terms prefilled from the latest offer in the Settlement log */
window.settlementAgreementTerms = function settlementAgreementTerms() {
  const saved = SettlementAgreement.state(caseData);
  if (saved) return saved;
  const ctx = getDocumentContext();
  const list = Settlement.offers(caseData);
  return SettlementAgreement.fromOffer(list[list.length - 1], { us: ctx.activeParty, them: ctx.isDefense ? ctx.plaintiff : ctx.defendant, ourRole: ctx.isDefense ? "defendant" : "plaintiff" });
};

/** Drafts the agreement and puts its payment and dismissal dates in the End the case checklist */
window.draftSettlementAgreement = function draftSettlementAgreement(terms) {
  const t = SettlementAgreement.save(caseData, { ...settlementAgreementTerms(), ...(terms || {}) });
  const missing = SettlementAgreement.problems(t);
  if (missing.length) return { error: missing.join(" ") };
  const ctx = getDocumentContext();
  const body = SettlementAgreement.bodyHtml(t, { plaintiff: ctx.plaintiff || "Plaintiff", defendant: ctx.defendant || "Defendant",
    caseName: [ctx.plaintiff, ctx.defendant].filter(Boolean).join(" v. "), caseNumber: ctx.caseNo, court: ctx.court ? ctx.court.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) : "" });
  createDraft("settlement-agreement", "Settlement Agreement and Release",
    `<div data-template="settlement-agreement" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">${body}</div>`);
  const dates = SettlementAgreement.closeOutDates(t);
  if (window.EndCase) EndCase.update(caseData, dates);
  saveCaseState();
  renderAll();
  return { draft: caseData.drafts[0], dates };
};

/** Flags for an agreement the other side sent */
window.checkTheirAgreement = function checkTheirAgreement(text) {
  return SettlementAgreement.check(text);
};

window.openSettlementAgreement = function openSettlementAgreement() {
  const A = SettlementAgreement;
  const t = settlementAgreementTerms();
  const wrap = document.createElement("div");
  wrap.className = "sa";
  const opt = (map, v) => Object.entries(map).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${saEsc(l)}</option>`).join("");
  wrap.innerHTML = `<div class="sa-tabs" role="tablist">
      <button type="button" class="btn btn-sm sa-tab is-active" data-tab="write" role="tab" aria-selected="true">Write ours</button>
      <button type="button" class="btn btn-sm sa-tab" data-tab="check" role="tab" aria-selected="false">Check theirs</button></div>
    <div class="sa-pane" data-pane="write">
      <p class="field-hint">Fill in what was agreed. The draft releases only the claims in this case, and only after payment clears. Read it, and have the other side sign it, before you dismiss anything.</p>
      <div class="sa-grid">
        <label>Who pays <input class="field-input" name="payer" value="${saEsc(t.payer)}"></label>
        <label>Who is paid <input class="field-input" name="payee" value="${saEsc(t.payee)}"></label>
        <label>Amount <input class="field-input" name="amount" inputmode="decimal" value="${t.amount ? saEsc(A.money(t.amount)) : ""}" placeholder="$5,000"></label>
        <label>Paid by <input type="date" class="field-input" name="payBy" value="${saEsc(t.payBy)}"></label>
        <label>How it is paid <input class="field-input" name="method" value="${saEsc(t.method)}"></label>
        <label>Release <select class="field-input" name="release">${opt(A.RELEASES, t.release)}</select></label>
        <label>Dismissal <select class="field-input" name="prejudice"><option value="with"${t.prejudice === "with" ? " selected" : ""}>With prejudice (can't be refiled)</option><option value="without"${t.prejudice === "without" ? " selected" : ""}>Without prejudice</option></select></label>
        <label>Who files it <select class="field-input" name="whoFiles"><option value="plaintiff"${t.whoFiles === "plaintiff" ? " selected" : ""}>Plaintiff</option><option value="defendant"${t.whoFiles === "defendant" ? " selected" : ""}>Defendant</option><option value="both"${t.whoFiles === "both" ? " selected" : ""}>Both, jointly</option></select></label>
        <label>Days after payment to file it <input type="number" min="0" max="90" class="field-input" name="dismissDays" value="${t.dismissDays}"></label>
        <label>Days to fix a late payment <input type="number" min="0" max="90" class="field-input" name="cureDays" value="${t.cureDays}"></label>
        <label>If they still don't pay <select class="field-input" name="lateRemedy">${opt(A.REMEDIES, t.lateRemedy)}</select></label>
      </div>
      <div class="sa-checks">
        <label><input type="checkbox" name="noAdmission"${t.noAdmission ? " checked" : ""}> No admission of liability</label>
        <label><input type="checkbox" name="confidential"${t.confidential ? " checked" : ""}> Keep the amount confidential (no money penalty)</label>
        <label><input type="checkbox" name="taxes"${t.taxes ? " checked" : ""}> Each side handles its own taxes</label>
      </div>
      <label class="sa-other">Other terms <textarea class="field-input" name="other" rows="2">${saEsc(t.other)}</textarea></label>
      <button type="button" class="btn btn-primary sa-draft">Draft the agreement</button>
    </div>
    <div class="sa-pane" data-pane="check" hidden>
      <p class="field-hint">Paste the agreement they sent. This looks for terms that often hurt the person signing; it can miss things, so read the whole agreement too.</p>
      <textarea class="field-input sa-theirs" rows="8" aria-label="Their agreement"></textarea>
      <button type="button" class="btn btn-primary sa-check">Check it</button>
      <div class="sa-flags" aria-live="polite"></div>
    </div>
    <p class="field-hint">This is information, not legal advice. A settlement usually ends your claims for good; consider having a lawyer review it before you sign.</p>`;
  const read = () => {
    const f = {};
    wrap.querySelectorAll('[data-pane="write"] [name]').forEach(el => { f[el.name] = el.type === "checkbox" ? el.checked : el.value; });
    return f;
  };
  wrap.addEventListener("click", ev => {
    const tab = ev.target.closest(".sa-tab");
    if (tab) {
      wrap.querySelectorAll(".sa-tab").forEach(b => { b.classList.toggle("is-active", b === tab); b.setAttribute("aria-selected", b === tab); });
      wrap.querySelectorAll(".sa-pane").forEach(p => { p.hidden = p.dataset.pane !== tab.dataset.tab; });
      return;
    }
    if (ev.target.closest(".sa-draft")) {
      const out = draftSettlementAgreement(read());
      if (out.error) return notify(out.error, "error");
      wrap.closest("dialog")?.close();
      notify(`Drafted. Payment due ${out.dates.paymentDue} and dismissal due ${out.dates.dismissalDue} are in End the case.`, "success");
    } else if (ev.target.closest(".sa-check")) {
      const flags = checkTheirAgreement(wrap.querySelector(".sa-theirs").value);
      wrap.querySelector(".sa-flags").innerHTML = flags.length
        ? `<p><strong>${flags.length}</strong> thing${flags.length === 1 ? "" : "s"} to ask about:</p><ul class="sa-flag-list">${flags.map(f => `<li><strong>${saEsc(f.label)}</strong><br><span class="field-hint">${saEsc(f.why)}</span></li>`).join("")}</ul>`
        : `<p>None of the common problem terms were found. Still read every paragraph before signing.</p>`;
    }
  });
  openDialog({ title: "Settlement agreement", content: wrap, actions: [{ label: "Close", value: "close" }] });
};
