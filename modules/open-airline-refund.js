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
    ${t.what.startsWith("bag") ? `<fieldset class="fly-bag"><legend>Bag claim</legend>
      <div class="fly-grid">${inp("fileRef", "File reference (from the bag report)")}${amt("bagFee", "Checked bag fee paid")}</div>
      ${t.bagItems.length ? `<table class="fly-items"><thead><tr><th>Item</th><th>Value</th><th>Kind</th><th>Receipt</th><th></th></tr></thead><tbody>${t.bagItems.map(x => `<tr><td>${e(x.label)}</td><td>${e(A.money(x.value))}</td><td>${e(x.kind === "interim" ? "Bought" : "In bag")}</td><td>${x.receipt ? "Yes" : "No"}</td><td><button type="button" class="btn btn-small" data-fly-del="${e(x.id)}" aria-label="Remove ${e(x.label)}">Remove</button></td></tr>`).join("")}</tbody></table>` : ""}
      <div class="fly-add"><input class="field-input" data-fly-new="label" placeholder="Toiletries, suit, laptop charger..." aria-label="Item"><input class="field-input" data-fly-new="value" inputmode="decimal" placeholder="Value ($)" aria-label="Item value"><select class="field-input" data-fly-new="kind" aria-label="Item kind">${Object.entries(A.ITEM_KINDS).map(([k, l]) => `<option value="${k}"${t.what === "bag-delayed" && k === "interim" ? " selected" : ""}>${e(l)}</option>`).join("")}</select><label class="fly-inline"><input type="checkbox" data-fly-new="receipt"> Receipt</label><button type="button" class="btn" data-fly-add>Add item</button></div>
      ${(() => { const T = A.bagTotals(caseData); return T.total ? `<p class="fly-bag-total">Claim total <strong>${e(A.money(T.total))}</strong>${T.bagFee ? ` (includes the ${e(A.money(T.bagFee))} bag fee)` : ""}</p>` : ""; })()}
    </fieldset>` : ""}
    ${status || d.refundBy || d.bagClaimBy ? `<p class="fly-total">${[status && `<strong>${e(status)}</strong>`, d.refundBy && `refund due about ${e(d.refundBy)}`, d.bagClaimBy && `bag claim by ${e(d.bagClaimBy)}`].filter(Boolean).join(" · ")}</p>` : ""}
    <div class="fly-actions">
      <button type="button" class="btn btn-primary" data-fly-doc="refund">Draft: ask for the refund</button>
      <button type="button" class="btn" data-fly-doc="bag">Draft: bag claim</button>
      <button type="button" class="btn" data-fly-doc="complaint">Draft: DOT complaint</button>
      <button type="button" class="btn" data-fly-open="card">Card dispute…</button>
      <button type="button" class="btn" data-fly-open="small">Small claims…</button>
    </div>
    <div class="fly-warn">${A.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">US rules for US and foreign airlines flying to, from or within the US. Information, not legal advice.</p>`;
};

window.openAirlineRefund = async function openAirlineRefund() {
  const A = AirlineRefund, wrap = document.createElement("div");
  wrap.className = "airline-refund";
  const draw = () => renderAirlineRefund(wrap);
  draw();
  wrap.addEventListener("change", ev => { const x = ev.target; if (!x.dataset.fly || x.dataset.flyNew) return; const r = A.set(caseData, { [x.dataset.fly]: x.value }); if (r.error) return notify(r.error, "error"); saveCaseState(); draw(); });
  wrap.addEventListener("click", ev => {
    const o = ev.target.closest("[data-fly-open]");
    if (o) { wrap.closest("dialog")?.close(); o.dataset.flyOpen === "small" ? openSmallClaims?.() : openBillingDispute?.(); return; }
    if (ev.target.closest("[data-fly-add]")) {
      const f = {}; wrap.querySelectorAll("[data-fly-new]").forEach(i => { f[i.dataset.flyNew] = i.type === "checkbox" ? i.checked : i.value; });
      const r = A.addBagItem(caseData, f); if (r.error) return notify(r.error, "error"); saveCaseState(); draw(); wrap.querySelector('[data-fly-new="label"]')?.focus(); return;
    }
    const del = ev.target.closest("[data-fly-del]");
    if (del) { A.removeBagItem(caseData, del.dataset.flyDel); saveCaseState(); draw(); return; }
    const b = ev.target.closest("[data-fly-doc]");
    if (!b) return;
    const r = draftAirlineDoc(b.dataset.flyDoc);
    r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success");
  });
  await openDialog({ title: "Airline refunds and delays", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
