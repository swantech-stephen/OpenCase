// Function Module: openTimeCosts, makeFeeSchedule (issue #176)
// The time and costs log: attorney time and case costs with the receipt as an exhibit, totals, a CSV and a captioned
// fee and cost schedule for a fee petition or bill of costs, and the costs as a line in the damages table. The logic
// is in time-costs.js.
window.openTimeCosts = async function openTimeCosts() {
  const wrap = document.createElement("div");
  wrap.className = "tc";
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const D = Damages;
  const exhibits = CaseDocs.exhibits(caseData);
  const receiptLabel = uid => (exhibits.find(x => x.uid && x.uid === uid) || {}).id || "";
  let kind = "time";
  const draw = () => {
    const s = TimeCosts.state(caseData);
    const t = TimeCosts.totals(caseData);
    const rows = TimeCosts.list(caseData);
    const inCosts = D.state(caseData).lines.some(l => l.fromCosts);
    wrap.innerHTML = `
      <div class="tc-form" role="group" aria-label="New entry">
        <label>Type <select class="field-input" name="kind"><option value="time"${kind === "time" ? " selected" : ""}>Time</option><option value="cost"${kind === "cost" ? " selected" : ""}>Cost</option></select></label>
        <label>Date <input type="date" class="field-input" name="date" value="${today}"></label>
        ${kind === "time" ? `
          <label>By <input class="field-input" name="who" placeholder="Initials"></label>
          <label>Hours <input class="field-input" name="hours" inputmode="decimal" placeholder="1.5"></label>
          <label>Rate <input class="field-input" name="rate" inputmode="decimal" value="${s.rate ? D.money(s.rate) : ""}" placeholder="$250"></label>`
        : `
          <label>Category <select class="field-input" name="category">${TimeCosts.COST_CATEGORIES.map(c => `<option>${c}</option>`).join("")}</select></label>
          <label>Amount <input class="field-input" name="amount" inputmode="decimal" placeholder="$211.00"></label>
          <label>Receipt <select class="field-input" name="receipt"><option value="">(none)</option>${exhibits.map(x => `<option value="${esc(x.uid || "")}">${esc(x.id)}${x.userDescription ? `: ${esc(x.userDescription.slice(0, 40))}` : ""}</option>`).join("")}</select></label>`}
        <label class="tc-wide">${kind === "time" ? "Work done" : "Item"} <input class="field-input" name="description"></label>
        <button type="button" class="btn" data-add>Add</button>
      </div>
      ${rows.length ? `<table class="tc-table"><thead><tr><th>Date</th><th>Type</th><th>Description</th><th class="num">Hours</th><th class="num">Amount</th><th></th></tr></thead><tbody>
        ${rows.map(e => `<tr data-entry="${esc(e.id)}"><td>${esc(e.date)}</td><td>${e.kind === "time" ? `Time${e.who ? ` · ${esc(e.who)}` : ""}` : esc(e.category)}</td><td>${esc(e.description)}${e.receipt ? ` <span class="muted">(${esc(receiptLabel(e.receipt))})</span>` : ""}</td><td class="num">${e.kind === "time" ? e.hours : ""}</td><td class="num">${D.money(TimeCosts.valueOf(e))}</td><td><button type="button" class="btn-action btn-danger" data-delete aria-label="Delete entry">✕</button></td></tr>`).join("")}
      </tbody></table>
      <p class="tc-totals">Fees ${D.money(t.fees)} (${t.hours} h) · Costs ${D.money(t.costs)} · <strong>Total ${D.money(t.total)}</strong></p>` : `<p class="panel-hint">Nothing logged yet.</p>`}
      <div class="tc-actions">
        <button type="button" class="btn btn-primary" data-draft="both"${rows.length ? "" : " disabled"}>Draft fee and cost schedule</button>
        <button type="button" class="btn" data-draft="costs"${t.costs ? "" : " disabled"}>Draft bill of costs</button>
        <button type="button" class="btn" data-csv${rows.length ? "" : " disabled"}>Download CSV</button>
        <label class="tc-check"><input type="checkbox" data-damages${inCosts ? " checked" : ""}${t.costs || inCosts ? "" : " disabled"}> Include costs in damages</label>
      </div>`;
  };
  const add = () => {
    const f = {};
    wrap.querySelectorAll(".tc-form [name]").forEach(el => { f[el.name] = el.value; });
    if (kind === "time" && f.rate) TimeCosts.state(caseData).rate = D.parseAmount(f.rate) || 0;
    const r = TimeCosts.add(caseData, { ...f, kind });
    if (r.error) { notify(r.error, "info"); return; }
    if (D.state(caseData).lines.some(l => l.fromCosts)) TimeCosts.syncDamages(caseData);
    saveCaseState();
    draw();
  };
  wrap.addEventListener("change", ev => {
    if (ev.target.name === "kind") { kind = ev.target.value; draw(); }
    else if (ev.target.matches("[data-damages]")) {
      if (ev.target.checked) TimeCosts.syncDamages(caseData);
      else { const d = D.state(caseData); d.lines = d.lines.filter(l => !l.fromCosts); }
      saveCaseState();
      renderAll();
      notify(ev.target.checked ? "The costs total is a line in the damages table, and follows it." : "Costs removed from the damages table.", "info");
    }
  });
  wrap.addEventListener("keydown", ev => {
    if (ev.key === "Enter" && ev.target.closest(".tc-form input")) { ev.preventDefault(); add(); }
  });
  wrap.addEventListener("click", ev => {
    if (ev.target.closest("[data-add]")) add();
    else if (ev.target.closest("[data-delete]")) {
      TimeCosts.remove(caseData, ev.target.closest("[data-entry]").dataset.entry);
      if (D.state(caseData).lines.some(l => l.fromCosts)) TimeCosts.syncDamages(caseData);
      saveCaseState();
      draw();
    } else if (ev.target.closest("[data-csv]")) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([TimeCosts.csv(caseData, receiptLabel)], { type: "text/csv" }));
      a.download = `time-and-costs-${today}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } else if (ev.target.closest("[data-draft]")) {
      makeFeeSchedule(ev.target.closest("[data-draft]").dataset.draft);
      wrap.closest("dialog")?.close();
    }
  });
  draw();
  await openDialog({ title: "Time and costs", content: wrap, actions: [{ label: "Close", value: "close" }] });
};

/** A captioned fee and cost schedule ("both") or bill of costs ("costs"), as a draft */
window.makeFeeSchedule = function makeFeeSchedule(include = "both") {
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const exhibits = CaseDocs.exhibits(caseData);
  const receiptLabel = uid => (exhibits.find(x => x.uid && x.uid === uid) || {}).id || "";
  const t = TimeCosts.totals(caseData);
  const title = include === "costs" ? "BILL OF COSTS" : "SCHEDULE OF ATTORNEY'S FEES AND COSTS";
  const intro = include === "costs"
    ? `${esc(ctx.activeParty || ctx.activeRole)} submits the following costs incurred in this action, totaling ${Damages.money(t.costs)}. Receipts are attached as the exhibits noted.`
    : `${esc(ctx.activeParty || ctx.activeRole)} submits the following schedule of attorney's fees (${t.hours} hours, ${Damages.money(t.fees)}) and costs (${Damages.money(t.costs)}) incurred in this action, totaling ${Damages.money(include === "fees" ? t.fees : t.total)}.`;
  const html = `<div data-template="fee-schedule" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    <p style="text-indent: 36pt;">${intro}</p>
    ${TimeCosts.scheduleHtml(caseData, { include, receiptLabel })}
    ${chrome.signatureBlock(ctx)}
  </div>`;
  createDraft(include === "costs" ? "bill-of-costs" : "fee-schedule", include === "costs" ? "Bill of Costs" : "Schedule of Attorney's Fees and Costs", html);
  notify(include === "costs" ? "Drafted the bill of costs." : "Drafted the fee and cost schedule.", "success");
};
