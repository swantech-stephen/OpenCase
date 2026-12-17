// Bill of costs (#534): the costs to claim after winning, sorted by what courts usually allow, with receipts, the
// deadline from the judgment, and the draft. The logic is in bill-of-costs.js; costs come from Time and costs.
const bcEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

window.billOfCostsLaw = function billOfCostsLaw() {
  try { return Jurisdictions.forCase(caseData).id === "GA" ? "GA" : "US"; } catch { return "US"; }
};

const bcExhibitOf = uid => (CaseDocs.exhibits(caseData).find(x => x.uid && x.uid === uid) || {}).id || "";

window.setBillOfCosts = function setBillOfCosts(fields) {
  const b = BillOfCosts.set(caseData, fields || {});
  saveCaseState(); renderAll();
  return b;
};

window.includeBillOfCostsLine = function includeBillOfCostsLine(id, include) {
  BillOfCosts.toggle(caseData, id, include);
  saveCaseState();
};

window.draftBillOfCosts = function draftBillOfCosts() {
  const t = BillOfCosts.totals(caseData);
  if (!t.count) return { error: "No costs to claim. Add them under Time and costs, with their receipts." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = "BILL OF COSTS";
  const body = BillOfCosts.body(caseData, { law: billOfCostsLaw(), filer: ctx.activeParty || "The prevailing party", money: Damages.money, exhibitOf: bcExhibitOf });
  createDraft("bill-of-costs", "Bill of Costs",
    `<div data-template="bill-of-costs" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
      ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${body}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, "Bill of Costs")}</div>`);
  saveCaseState();
  return { draft: caseData.drafts[0], total: t.claimed, missingReceipts: t.missingReceipts };
};

window.openBillOfCosts = function openBillOfCosts() {
  const B = BillOfCosts, D = Damages;
  B.state(caseData);
  const wrap = document.createElement("div");
  wrap.className = "bc";
  const draw = () => {
    const law = billOfCostsLaw();
    const ls = B.lines(caseData), t = B.totals(caseData), d = B.deadline(caseData, law), st = B.state(caseData);
    const tag = a => (a === true ? `<span class="bc-tag bc-yes">Usually allowed</span>` : a === false ? `<span class="bc-tag bc-no">Usually not</span>` : `<span class="bc-tag bc-check">Check</span>`);
    wrap.innerHTML = `<p class="field-hint">The side that wins can usually ask the other side to pay its court costs (not attorney time), but only by filing a bill of costs on time, with receipts. Costs come from Time and costs.</p>
      <div class="bc-grid">
        <label>Judgment entered <input type="date" class="field-input" name="judgmentOn" value="${bcEsc(B.judgmentOn(caseData))}"></label>
        <label>Days to file (from your court's rule) <input type="number" min="1" class="field-input" name="days" value="${st.days || ""}" placeholder="${B.LAWS[law].days}"></label>
        <label class="bc-check-label"><input type="checkbox" name="filed"${st.filed ? " checked" : ""}> Filed</label>
      </div>
      <p class="bc-deadline" role="status">${d ? `File by <strong>${bcEsc(d.due)}</strong> (${d.days} days from ${bcEsc(d.from)}). ${bcEsc(d.note)}` : "Enter the judgment date to see the deadline."}</p>
      ${ls.length ? `<table class="bc-table"><thead><tr><th>Claim</th><th>Date</th><th>Kind</th><th>Description</th><th>Receipt</th><th class="num">Amount</th></tr></thead><tbody>
        ${ls.map(l => `<tr class="${l.allowed === false ? "bc-out" : ""}"><td><input type="checkbox" data-line="${bcEsc(l.id)}" aria-label="Claim ${bcEsc(l.description)}"${l.included ? " checked" : ""}${l.allowed === false ? " disabled" : ""}></td>
          <td>${bcEsc(l.date)}</td><td>${bcEsc(l.category)}<br>${tag(l.allowed)}</td><td>${bcEsc(l.description)}<span class="field-hint bc-basis">${bcEsc(l.basis)}</span></td>
          <td>${l.category === "Time" ? "" : l.missingReceipt ? `<span class="bc-missing">Missing</span>` : bcEsc(bcExhibitOf(l.receipt) || "Attached")}</td><td class="num">${D.money(l.amount)}</td></tr>`).join("")}
        </tbody></table>
        <p><strong>Claiming ${D.money(t.claimed)}</strong> in ${t.count} item${t.count === 1 ? "" : "s"}.${t.missingReceipts ? ` <span class="bc-missing">${t.missingReceipts} without a receipt</span>: attach them in Time and costs.` : ""}</p>`
        : `<p class="muted">No costs logged. Add filing fees, service fees, transcripts and copies under Time and costs, each with its receipt.</p>`}
      <div class="bc-actions"><button type="button" class="btn btn-primary bc-draft">Draft the bill of costs</button>
        <button type="button" class="btn bc-costs">Time and costs</button></div>
      <p class="field-hint">${bcEsc(B.LAWS[law].rule)}. ${bcEsc(B.CHECK)} This is information, not legal advice.</p>`;
  };
  wrap.addEventListener("change", ev => {
    const el = ev.target;
    if (el.dataset.line) { includeBillOfCostsLine(el.dataset.line, el.checked); draw(); return; }
    if (el.name === "judgmentOn") setBillOfCosts({ judgmentOn: el.value });
    else if (el.name === "days") setBillOfCosts({ days: el.value });
    else if (el.name === "filed") setBillOfCosts({ filed: el.checked });
    else return;
    draw();
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.matches(".bc-costs")) { wrap.closest("dialog")?.close(); openTimeCosts(); }
    else if (b.matches(".bc-draft")) {
      const out = draftBillOfCosts();
      if (out.error) return notify(out.error, "error");
      wrap.closest("dialog")?.close();
      notify(out.missingReceipts ? `Drafted. ${out.missingReceipts} item${out.missingReceipts === 1 ? " has" : "s have"} no receipt yet.` : "Drafted the bill of costs. Prepare for filing attaches the receipts.", out.missingReceipts ? "warning" : "success");
    }
  });
  draw();
  openDialog({ title: "Bill of costs", content: withRuleSourceNote(wrap), actions: [{ label: "Close", value: "close" }] });
};
