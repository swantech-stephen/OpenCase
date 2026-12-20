// Fee waiver (#499): the window with the income and expenses form, the numbers against the poverty guidelines, the
// draft affidavit or declaration, and the court's answer. The logic is in fee-waiver.js.
/** The jurisdiction whose fee waiver law applies ("US", "GA", …) */
window.feeWaiverLaw = function feeWaiverLaw() { try { return Jurisdictions.forCase(caseData).id || ""; } catch { return ""; } };
const fwLawId = () => feeWaiverLaw();

/** Saves the fee waiver fields (merged with what's saved) and keeps the pay-by date on the calendar */
window.saveFeeWaiver = function saveFeeWaiver(fields, { render = true } = {}) {
  caseData.feeWaiver = FeeWaiver.clean(fields, caseData.feeWaiver || {});
  FeeWaiver.syncCalendar(caseData, caseData.feeWaiver);
  saveCaseState();
  if (render) renderAll();
  return caseData.feeWaiver;
};

/** Drafts the affidavit (or federal declaration) from the saved numbers, with the caption and signature block */
window.draftFeeWaiver = function draftFeeWaiver() {
  const ctx = getDocumentContext();
  const law = FeeWaiver.lawOf(fwLawId());
  const title = law.oath === "declaration" ? "DECLARATION IN SUPPORT OF APPLICATION TO PROCEED WITHOUT PREPAYING FEES OR COSTS" : "AFFIDAVIT OF INDIGENCE";
  const chrome = courtDocumentChrome();
  const body = FeeWaiver.bodyHtml(caseData.feeWaiver || {}, { name: ctx.activeParty || "", lawId: fwLawId() });
  const html = `<div data-template="fee-waiver" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${body}${chrome.signatureBlock(ctx)}${FeeWaiver.notaryHtml(fwLawId())}
  </div>`;
  createDraft("fee-waiver", law.oath === "declaration" ? "Declaration to Proceed Without Prepaying Fees" : "Affidavit of Indigence", html);
  return caseData.drafts[0];
};

/**
 * Shows the monthly averages Payments gives for each kind of expense (#1163) and fills them in if the person agrees.
 * Returns true when something was filled.
 */
window.feeWaiverFromPayments = async function feeWaiverFromPayments() {
  const months = 3;
  const out = FeeWaiver.fromPayments(caseData, { months });
  const month = ym => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const rows = Object.entries(FeeWaiver.EXPENSES).filter(([k]) => out.expenses[k]);
  if (!rows.length) { notify(`Payments has no household spending from ${month(out.from)} through ${month(out.to)} to average.`, "info"); return false; }
  const box = document.createElement("div");
  box.className = "fw-from-payments";
  box.innerHTML = `<p>The monthly average of what Payments shows was paid from ${esc(month(out.from))} through ${esc(month(out.to))}. Check each number; change any that don't fit a usual month.</p>
    <table class="fw-pay-table"><thead><tr><th>Expense</th><th>Now</th><th>From Payments</th></tr></thead><tbody>${rows.map(([k, label]) => `<tr><td>${esc(label)}</td><td>${caseData.feeWaiver?.expenses?.[k] ? esc(FeeWaiver.money(caseData.feeWaiver.expenses[k])) : "—"}</td><td>${esc(FeeWaiver.money(out.expenses[k]))} <span class="field-hint">(${out.counts[k]} line${out.counts[k] === 1 ? "" : "s"})</span></td></tr>`).join("")}</tbody></table>
    ${out.skipped ? `<p class="field-hint">${out.skipped} line${out.skipped === 1 ? " was" : "s were"} left out: business or farm costs, or ones that don't fit a kind here. Sort them in Payments → Money by category to include them.</p>` : ""}`;
  const go = await openDialog({ title: "Fill expenses from Payments", content: box, actions: [{ label: "Cancel", value: null }, { label: "Fill these in", value: "fill", variant: "primary" }] });
  if (go !== "fill") return false;
  const f = FeeWaiver.clean(caseData.feeWaiver || {});
  rows.forEach(([k]) => { f.expenses[k] = out.expenses[k]; });
  saveFeeWaiver(f);
  notify(`Filled ${rows.length} expense${rows.length === 1 ? "" : "s"} from Payments. Check them before you file.`, "success");
  return true;
};

window.openFeeWaiver = async function openFeeWaiver() {
  const wrap = document.createElement("div");
  wrap.className = "fee-waiver";
  const lawId = fwLawId();
  const law = FeeWaiver.lawOf(lawId);
  const money = (group, keys) => Object.entries(keys).map(([k, label]) => `<label>${esc(label)} <input class="field-input" type="number" min="0" step="any" inputmode="decimal" data-fw-group="${group}" name="${k}" value="${(caseData.feeWaiver?.[group]?.[k]) || ""}"></label>`).join("");
  const draw = () => {
    const f = FeeWaiver.clean(caseData.feeWaiver || {});
    const form = FeeWaiver.courtForm(typeof CourtForms !== "undefined" ? CourtForms.list(caseData) : []);
    wrap.innerHTML = `<p class="field-hint">If you can't afford the court's fees, you can ask the court to let you file without paying them: ${esc(law.name)}${law.cite ? ` (${esc(law.cite)})` : ""}. ${esc(law.note)}</p>
      <div class="fw-row">
        <label>People in your household <input class="field-input" type="number" min="1" max="20" name="household" value="${f.household}"></label>
        <label>Where you live <select class="field-input" name="region">${Object.entries(FeeWaiver.GUIDELINES.regions).map(([k, r]) => `<option value="${k}"${f.region === k ? " selected" : ""}>${esc(r.label)}</option>`).join("")}</select></label>
        <label>Employer <input class="field-input" name="employer" value="${esc(f.employer)}"></label>
      </div>
      <fieldset><legend>Monthly income</legend><div class="fw-grid">${money("income", FeeWaiver.INCOME)}</div></fieldset>
      <fieldset><legend>Necessary monthly expenses</legend><div class="fw-grid">${money("expenses", FeeWaiver.EXPENSES)}</div>
        ${(caseData.payments?.lines || []).length ? `<button type="button" class="btn" data-fw-payments>Fill from Payments</button>` : ""}</fieldset>
      <fieldset><legend>What you own</legend><div class="fw-grid">${money("assets", FeeWaiver.ASSETS)}</div></fieldset>
      <fieldset><legend>Public benefits you receive</legend><div class="fw-benefits">${Object.entries(FeeWaiver.BENEFITS).map(([k, label]) => `<label class="fw-check"><input type="checkbox" name="benefits" value="${k}"${f.benefits.includes(k) ? " checked" : ""}> ${esc(label)}</label>`).join("")}</div></fieldset>
      <label>Debts <textarea class="field-input" name="debts" rows="2">${esc(f.debts)}</textarea></label>
      <label>Anything else the court should know <textarea class="field-input" name="explain" rows="2">${esc(f.explain)}</textarea></label>
      <div class="fw-summary" aria-live="polite"><strong>The numbers</strong><ul>${FeeWaiver.summary(f).map(t => `<li>${esc(t)}</li>`).join("")}</ul>
        <p class="field-hint">Poverty guidelines for ${FeeWaiver.GUIDELINES.year}; <a href="${FeeWaiver.GUIDELINES.source}" target="_blank" rel="noopener">check the current figures</a>.</p></div>
      <div class="fw-actions">
        <button type="button" class="btn btn-primary" data-fw-draft>Draft the ${law.oath === "declaration" ? "declaration" : "affidavit"}</button>
        ${form ? `<button type="button" class="btn" data-fw-form="${esc(form.id)}">Fill your court's form (${esc(form.title)})</button>` : `<button type="button" class="btn" data-fw-forms>Add your court's form</button>`}
      </div>
      <fieldset class="fw-outcome"><legend>The court's answer</legend><div class="fw-row">
        <label>Filed on <input class="field-input" type="date" name="filedOn" value="${esc(f.filedOn)}"></label>
        <label>Result <select class="field-input" name="outcome">${Object.entries(FeeWaiver.OUTCOMES).map(([k, t]) => `<option value="${k}"${f.outcome === k ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>
        <label>Pay by <input class="field-input" type="date" name="payBy" value="${esc(f.payBy)}"></label>
      </div><label>Notes <input class="field-input" name="note" value="${esc(f.note)}"></label>
      ${FeeWaiver.payEvent(f) ? `<p class="field-hint">On the calendar: pay the filing fee by ${esc(DiscoveryResponse.formatDate(f.payBy))}.</p>` : ""}</fieldset>
      <p class="field-hint">General information, not legal advice. Each court decides fee waivers its own way.</p>`;
  };
  const read = () => {
    const out = { income: {}, expenses: {}, assets: {}, benefits: [] };
    wrap.querySelectorAll("[name]").forEach(el => {
      if (el.dataset.fwGroup) out[el.dataset.fwGroup][el.name] = el.value;
      else if (el.name === "benefits") { if (el.checked) out.benefits.push(el.value); }
      else out[el.name] = el.value;
    });
    return out;
  };
  let timer = null;
  const refresh = (render = true) => {
    saveFeeWaiver(read(), { render });
    const box = wrap.querySelector(".fw-summary ul");
    if (box) box.innerHTML = FeeWaiver.summary(caseData.feeWaiver).map(t => `<li>${esc(t)}</li>`).join("");
  };
  wrap.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => refresh(false), 250); });
  wrap.addEventListener("change", ev => { clearTimeout(timer); refresh(); if (ev.target.matches('[name="outcome"], [name="payBy"]')) draw(); });
  wrap.addEventListener("click", ev => {
    if (ev.target.closest("[data-fw-draft]")) { clearTimeout(timer); refresh(); wrap.closest("dialog")?.close(); draftFeeWaiver(); return; }
    const f = ev.target.closest("[data-fw-form]");
    if (f) { refresh(); wrap.closest("dialog")?.close(); return openCourtForms(f.dataset.fwForm); }
    if (ev.target.closest("[data-fw-forms]")) { refresh(); wrap.closest("dialog")?.close(); return openCourtForms(); }
    if (ev.target.closest("[data-fw-payments]")) { clearTimeout(timer); refresh(false); return feeWaiverFromPayments().then(filled => { if (filled) draw(); }); }
  });
  draw();
  await openDialog({ title: "Fee waiver", content: wrap, actions: [{ label: "Close", value: "close" }] });
  clearTimeout(timer);
};
