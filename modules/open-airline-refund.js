// Function Module: Airline refunds and delays (#839). What happened to the flight or bag, what was paid and spent, and
// drafts of a refund request, a bag claim and a DOT complaint. Logic in airline-refund.js.
window.flyEsc = function flyEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the refund or compensation request ("refund"), bag claim ("bag") or DOT complaint ("complaint") */
window.draftAirlineDoc = function draftAirlineDoc(which = "refund") {
  const A = AirlineRefund;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "refund" ? ["Request to the airline for a refund or compensation", A.refundHtml(caseData, { name })]
    : which === "bag" ? ["Checked bag claim", A.bagClaimHtml(caseData, { name })]
    : which === "complaint" ? ["Complaint to the Department of Transportation", A.complaintHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is refund, bag or complaint." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderAirlineRefund = function renderAirlineRefund(wrap) {
  const A = AirlineRefund, e = flyEsc, t = A.read(caseData), d = A.dates(caseData), owed = A.refundOwed(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-fly="${k}" value="${e(t[k] || "")}"${type === "num" ? ' inputmode="decimal"' : ""}></label>`;
  const amt = (k, label) => `<label>${label} <input class="field-input" data-fly="${k}" value="${t[k] ? (t[k] / 100).toFixed(2) : ""}" inputmode="decimal"></label>`;
  const sel = (k, label, opts) => `<label>${label} <select class="field-input" data-fly="${k}"><option value="">—</option>${Object.entries(opts).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const yn = { yes: "Yes", no: "No" };
  const status = owed === "likely" ? "Refund of the fare likely owed" : owed === "bag-fee" ? "Bag fee refund likely owed" : t.what === "denied" && A.bumpPercent(caseData) ? `Compensation: ${A.bumpPercent(caseData)}% of the one-way fare, up to the DOT cap` : "";
  wrap.innerHTML = `
    <p class="field-hint">Ask in writing, keep every receipt and screenshot, and don't accept a voucher if you want your money back.</p>
    <div class="fly-grid">
      ${inp("airline", "Airline")}${inp("flight", "Flight number")}${inp("confirmation", "Confirmation code")}${inp("flightOn", "Flight date", "date")}
      ${sel("what", "What happened", A.WHAT)}${sel("international", "International trip?", yn)}${inp("delayHours", "Hours late", "num")}${sel("acceptedAlt", "Took the alternative?", yn)}
      ${amt("fare", "Fare paid")}${sel("paidBy", "Paid with", A.PAID)}${amt("expenses", "Your expenses")}${inp("offered", "What they offered")}
      ${inp("refundAskedOn", "Asked for refund", "date")}${inp("refundOn", "Refund received", "date")}${inp("bagReportedOn", "Bag reported", "date")}${inp("bagReceivedOn", "Got the bag back", "date")}
      ${inp("complaintOn", "DOT complaint filed", "date")}${inp("cardDisputeOn", "Card dispute filed", "date")}</div>
    ${status || d.refundBy || d.bagClaimBy ? `<p class="fly-total">${[status && `<strong>${e(status)}</strong>`, d.refundBy && `refund due about ${e(d.refundBy)}`, d.bagClaimBy && `bag claim by ${e(d.bagClaimBy)}`].filter(Boolean).join(" · ")}</p>` : ""}
    <div class="fly-actions">
      <button type="button" class="btn btn-primary" data-fly-doc="refund">Draft: ask for the refund</button>
      <button type="button" class="btn" data-fly-doc="bag">Draft: bag claim</button>
      <button type="button" class="btn" data-fly-doc="complaint">Draft: DOT complaint</button>
      <button type="button" class="btn" data-fly-open="card">Card dispute…</button>
    </div>
    <div class="fly-warn">${A.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">US rules for US and foreign airlines flying to, from or within the US. Information, not legal advice.</p>`;
};

window.openAirlineRefund = async function openAirlineRefund() {
  const A = AirlineRefund, wrap = document.createElement("div");
  wrap.className = "airline-refund";
  const draw = () => renderAirlineRefund(wrap);
  draw();
  wrap.addEventListener("change", ev => { const x = ev.target; if (!x.dataset.fly) return; const r = A.set(caseData, { [x.dataset.fly]: x.value }); if (r.error) return notify(r.error, "error"); saveCaseState(); draw(); });
  wrap.addEventListener("click", ev => {
    if (ev.target.closest("[data-fly-open]")) { wrap.closest("dialog")?.close(); openBillingDispute?.(); return; }
    const b = ev.target.closest("[data-fly-doc]");
    if (!b) return;
    const r = draftAirlineDoc(b.dataset.flyDoc);
    r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success");
  });
  await openDialog({ title: "Airline refunds and delays", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
