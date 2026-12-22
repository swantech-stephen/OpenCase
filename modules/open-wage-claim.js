// Function Module: Unpaid wages and overtime (#781). A week-by-week log, the shortfall with overtime and the minimum
// wage, the federal time limit, a demand letter, and the total sent to Damages. Logic in wage-claim.js.

/** Puts the unpaid total on one "Lost wages" line in Damages (updates it, or removes it at zero); returns the amount */
window.syncWageDamages = function syncWageDamages() {
  const s = WageClaim.state(caseData), t = WageClaim.totals(caseData), d = Damages.state(caseData);
  const line = d.lines.find(l => l.id === s.damagesLineId);
  if (!t.unpaid) { if (line) d.lines = d.lines.filter(l => l !== line); s.damagesLineId = ""; return 0; }
  const description = `Unpaid wages and overtime${s.employer ? ` (${s.employer})` : ""}, ${t.weeks} week${t.weeks === 1 ? "" : "s"}`;
  if (line) Object.assign(line, { amount: t.unpaid, description, proposed: false });
  else s.damagesLineId = Damages.addLine(caseData, { category: "Lost wages", description, amount: t.unpaid }).id;
  return t.unpaid;
};

/** Drafts the demand letter; returns { title } or { error } */
window.draftWageDemand = function draftWageDemand() {
  if (!WageClaim.read(caseData).weeks.length) return { error: "Add the weeks you worked first." };
  if (!WageClaim.totals(caseData).unpaid) return { error: "By these numbers nothing is unpaid yet." };
  const ctx = getDocumentContext();
  const html = `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${WageClaim.demandHtml(caseData, { name: ctx.activeParty || "" })}</div>`;
  createDraft("letter", "Demand for unpaid wages", html);
  saveCaseState();
  return { title: "Demand for unpaid wages" };
};

window.renderWageClaim = function renderWageClaim(wrap) {
  const W = WageClaim, e = esc, s = W.read(caseData), list = W.weeks(caseData), t = W.totals(caseData), m = W.money;
  const rateText = c => (c ? (c / 100).toFixed(2) : "");
  wrap.innerHTML = `
    <p class="field-hint">Owed overtime or paid less than you earned? Log each week: hours worked and what you were paid. Hours over 40 in a week are figured at 1.5 times your rate. Keeping your hours on your phone? The <button type="button" class="btn-link" onclick="this.closest('dialog')?.close(); openWorkClock()">Work hours clock</button> can copy them here. Have pay stubs? <button type="button" class="btn-link" data-wc-stubs onclick="this.closest('dialog')?.close(); openPayStubs()">Read pay stubs</button> fills what you were paid.</p>
    <div class="wc-grid">
      <label>Employer <input class="field-input" data-wc="employer" value="${e(s.employer || "")}"></label>
      <label>Hourly rate <input class="field-input" data-wc="rate" inputmode="decimal" value="${e(rateText(s.rate))}" placeholder="15.00"></label>
      <label>State or city minimum wage <input class="field-input" data-wc="stateMinimum" inputmode="decimal" value="${e(rateText(s.stateMinimum))}" placeholder="federal ${m(W.FEDERAL_MINIMUM)}"></label>
      <label>Suit filed <input type="date" class="field-input" data-wc="filedOn" value="${e(s.filedOn || "")}"></label>
      <label class="wc-check"><input type="checkbox" data-wc-flag="willful"${s.willful ? " checked" : ""}> They knew or didn't care that it broke the law (3 years back instead of 2)</label>
    </div>
    <div class="wc-table-wrap"><table class="wc-table"><thead><tr><th>Week of</th><th>Hours</th><th>Overtime</th><th>Rate</th><th>Owed</th><th>Paid</th><th>Unpaid</th><th></th></tr></thead><tbody>
      ${list.map(w => `<tr class="${w.inTime ? "" : "is-out"}"><td>${e(w.weekOf)}</td><td>${w.hours}</td><td>${w.overtimeHours}</td><td>${e(m(w.regular))}</td><td>${e(m(w.owed))}</td><td>${e(m(w.paid))}</td><td>${e(m(w.short))}</td><td><button type="button" class="btn btn-small" data-wc-remove="${e(w.id)}" aria-label="Remove week of ${e(w.weekOf)}">×</button></td></tr>`).join("") || `<tr><td colspan="8" class="field-hint">No weeks yet.</td></tr>`}
    </tbody></table></div>
    <div class="wc-grid wc-add">
      <label>Week starting <input type="date" class="field-input" data-wc-new="weekOf"></label>
      <label>Hours worked <input class="field-input" data-wc-new="hours" inputmode="decimal"></label>
      <label>Paid that week <input class="field-input" data-wc-new="paid" inputmode="decimal"></label>
      <label>Rate if different <input class="field-input" data-wc-new="rate" inputmode="decimal"></label>
      <button type="button" class="btn" data-wc-add>Add week</button>
    </div>
    <details class="wc-paste"><summary>Paste many weeks</summary>
      <p class="field-hint">One week per line: date, hours, paid (and a rate if it changed), e.g. <code>2026-03-02, 52, 600</code>. Works from a spreadsheet.</p>
      <textarea class="field-input" rows="4" data-wc-paste aria-label="Weeks to add, one per line: date, hours, paid"></textarea><button type="button" class="btn" data-wc-import>Add these weeks</button>
    </details>
    <div class="wc-total"><div><span>Unpaid within the time limit</span><strong>${e(m(t.unpaid))}</strong></div><div><span>With equal liquidated damages (possible)</span><strong>${e(m(t.withLiquidated))}</strong></div><div><span>Overtime hours</span><strong>${t.overtimeHours}</strong></div></div>
    <div class="wc-warn">${W.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <details class="wc-records"><summary>Records to ask the employer for</summary><ul>${W.RECORDS.map(r => `<li>${e(r)}</li>`).join("")}</ul></details>
    <div class="wc-actions"><button type="button" class="btn" data-wc-damages>Add to Damages</button><button type="button" class="btn btn-primary" data-wc-draft>Draft the demand letter</button></div>
    <p class="field-hint">Federal rules shown; your state may give more. Information, not legal advice.</p>`;
};

window.openWageClaim = async function openWageClaim() {
  const wrap = document.createElement("div");
  wrap.className = "wage-claim";
  const draw = () => renderWageClaim(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    let r;
    if (t.dataset.wc) r = WageClaim.set(caseData, { [t.dataset.wc]: t.value });
    else if (t.dataset.wcFlag) r = WageClaim.set(caseData, { [t.dataset.wcFlag]: t.checked });
    else return;
    if (r.error) return notify(r.error, "error");
    saveCaseState(); draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-wc-add")) {
      const v = k => wrap.querySelector(`[data-wc-new="${k}"]`).value;
      const r = WageClaim.addWeek(caseData, { weekOf: v("weekOf"), hours: v("hours"), paid: v("paid"), rate: v("rate") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    } else if (b.hasAttribute("data-wc-import")) {
      const r = WageClaim.importRows(caseData, wrap.querySelector("[data-wc-paste]").value);
      if (r.added.length) saveCaseState();
      notify(`${r.added.length} week${r.added.length === 1 ? "" : "s"} added.${r.errors.length ? ` ${r.errors.slice(0, 3).join(" ")}` : ""}`, r.errors.length ? "error" : "success");
      draw();
    } else if (b.dataset.wcRemove) {
      WageClaim.removeWeek(caseData, b.dataset.wcRemove); saveCaseState(); draw();
    } else if (b.hasAttribute("data-wc-damages")) {
      const amt = syncWageDamages(); saveCaseState();
      notify(amt ? `Damages now shows ${WageClaim.money(amt)} in unpaid wages.` : "Nothing unpaid to add.", amt ? "success" : "info");
    } else if (b.hasAttribute("data-wc-draft")) {
      const r = draftWageDemand();
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}".`, "success");
    }
  });
  await openDialog({ title: "Unpaid wages and overtime", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
