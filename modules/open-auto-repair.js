// Function Module: Auto repair shop dispute (#912). The estimate, each charge and who approved it, contacts with the shop,
// the rules that often apply and drafts. Logic in auto-repair.js.
window.arpEsc = function arpEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the dispute letter ("dispute"), the request for records and old parts ("parts") or the complaint summary ("complaint") */
window.draftAutoRepairDoc = function draftAutoRepairDoc(which = "dispute") {
  const A = AutoRepair;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "dispute" ? ["Dispute to the repair shop", A.disputeHtml(caseData, { name })]
    : which === "parts" ? ["Request for invoice, authorization records and old parts", A.partsHtml(caseData, { name })]
    : which === "complaint" ? ["Auto repair complaint summary", A.complaintHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is dispute, parts or complaint." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderAutoRepair = function renderAutoRepair(wrap) {
  const A = AutoRepair, e = arpEsc, t = A.read(caseData), s = A.totals(caseData), d = A.dates(caseData), has = k => t.problems.includes(k);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-arp="${k}" value="${e(type === "num" ? (t[k] ? (t[k] / 100).toFixed(2) : "") : t[k])}"></label>`;
  const box = (k, label) => `<label class="arp-check"><input type="checkbox" data-arp="${k}"${t[k] ? " checked" : ""}> ${label}</label>`;
  wrap.innerHTML = `
    <h4 class="arp-first">What went wrong</h4>
    <div class="arp-problems">${Object.entries(A.PROBLEMS).map(([k, v]) => `<label><input type="checkbox" data-arp-problem="${k}"${has(k) ? " checked" : ""}> ${e(v)}</label>`).join("")}</div>
    <h4>The shop and the estimate</h4>
    <div class="arp-grid">${inp("shop", "Shop")}${inp("address", "Shop address")}${inp("state", "State (two letters)")}${inp("car", "Year, make and model")}
      ${inp("estimate", "Estimate ($)", "num")}${inp("estimateOn", "Estimate date", "date")}
      ${box("estimateWritten", "The estimate was in writing")}${box("carHeld", "The shop is holding my car")}
      <label>Paid by <select class="field-input" data-arp="paidBy"><option value="">Not paid yet</option>${Object.entries(A.PAID).map(([o, l]) => `<option value="${o}"${t.paidBy === o ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      ${t.paidBy ? inp("paidOn", "Paid on", "date") : ""}
      ${t.paidBy ? box("paidUnderProtest", "Paid under protest") : ""}
      ${inp("demandSentOn", "Dispute letter sent", "date")}</div>
    <h4>Charges on the invoice</h4>
    ${t.lines.length ? `<table class="arp-lines"><thead><tr><th>Charge</th><th>Amount</th><th>Approval</th><th></th></tr></thead><tbody>${t.lines.map(x => `<tr class="arp-${x.approved}"><td>${e(x.desc)}</td><td class="arp-amt">${e(A.money(x.amount))}</td><td>${e(A.APPROVED[x.approved])}${x.approvedOn ? ` · ${e(x.approvedOn)}` : ""}</td><td><button type="button" class="btn btn-sm" data-arp-remove="${e(x.id)}" aria-label="Remove ${e(x.desc)}">Remove</button></td></tr>`).join("")}</tbody></table>` : ""}
    <div class="arp-add arp-add-line">
      <input class="field-input" data-line="desc" placeholder="Charge (part or labor)" aria-label="Charge">
      <input class="field-input" data-line="amount" inputmode="decimal" placeholder="Amount ($)" aria-label="Amount">
      <select class="field-input" data-line="approved" aria-label="Approval">${Object.entries(A.APPROVED).map(([k, v]) => `<option value="${k}"${k === "none" ? " selected" : ""}>${e(v)}</option>`).join("")}</select>
      <input type="date" class="field-input" data-line="approvedOn" aria-label="Approved on">
      <button type="button" class="btn" data-arp-add-line>Add charge</button></div>
    <div class="arp-info">${s.charged ? `<div class="arp-totals"><span>Charged <strong>${e(A.money(s.charged))}</strong></span>${s.overEstimate ? `<span>Over the estimate <strong>${e(A.money(s.overEstimate))}</strong></span>` : ""}${s.notApproved ? `<span>No approval recorded <strong>${e(A.money(s.notApproved))}</strong></span>` : ""}</div>` : ""}
      ${d.cardDisputeBy || d.demandAnswerBy ? `<ul class="arp-dates">${d.cardDisputeBy ? `<li>Card dispute by <strong>${e(d.cardDisputeBy)}</strong> to be safe</li>` : ""}${d.demandAnswerBy ? `<li>Shop's answer due <strong>${e(d.demandAnswerBy)}</strong></li>` : ""}</ul>` : ""}</div>
    <h4>Contacts with the shop</h4>
    ${t.events.length ? `<ul class="arp-list">${t.events.map(x => `<li>${e(x.date)} · ${e(A.EVENT[x.kind])}${x.who ? ` · ${e(x.who)}` : ""}${x.said ? ` · ${e(x.said)}` : ""} <button type="button" class="btn btn-sm" data-arp-remove="${e(x.id)}" aria-label="Remove contact on ${e(x.date)}">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="arp-add arp-add-event">
      <input type="date" class="field-input" data-new="date" aria-label="Contact date">
      <select class="field-input" data-new="kind" aria-label="How">${Object.entries(A.EVENT).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select>
      <input class="field-input" data-new="who" placeholder="Who" aria-label="Who">
      <input class="field-input" data-new="said" placeholder="What they said" aria-label="What they said">
      <button type="button" class="btn" data-arp-add-event>Add contact</button></div>
    <div class="arp-actions">
      <button type="button" class="btn btn-primary" data-arp-doc="dispute">Draft: dispute letter</button>
      <button type="button" class="btn" data-arp-doc="parts">Draft: ask for invoice and old parts</button>
      <button type="button" class="btn" data-arp-doc="complaint">Draft: complaint</button></div>
    <div class="arp-links">
      <button type="button" class="btn-link" data-arp-open="card">Card charge dispute</button>
      <button type="button" class="btn-link" data-arp-open="smallclaims">Small claims</button>
      <button type="button" class="btn-link" data-arp-open="dealer">Car dealer problems</button></div>
    <div class="arp-warn">${A.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openAutoRepair = async function openAutoRepair() {
  const A = AutoRepair, wrap = document.createElement("div");
  wrap.className = "auto-repair";
  const draw = () => renderAutoRepair(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    // A typed field: refresh only the totals, dates and warnings, so the field being typed into next isn't replaced
    const fresh = document.createElement("div"); renderAutoRepair(fresh);
    ["arp-info", "arp-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  // Keep what's typed as it's typed, so a redraw from another field (a list or a checkbox) never drops it
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.dataset.arp && x.tagName === "INPUT" && x.type !== "checkbox" && x.type !== "date") AutoRepair.set(caseData, { [x.dataset.arp]: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.arpProblem) done(A.toggleProblem(caseData, x.dataset.arpProblem, x.checked));
    else if (x.dataset.arp) done(A.set(caseData, { [x.dataset.arp]: x.type === "checkbox" ? x.checked : x.value }), x.tagName !== "INPUT" || x.type === "checkbox");
  });
  const fields = sel => { const f = {}; wrap.querySelectorAll(sel).forEach(i => { f[i.dataset.line || i.dataset.new] = i.value; }); return f; };
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("arpAddLine" in b.dataset) done(A.addLine(caseData, fields(".arp-add-line [data-line]")));
    else if ("arpAddEvent" in b.dataset) done(A.addEvent(caseData, fields(".arp-add-event [data-new]")));
    else if (b.dataset.arpRemove) done(A.remove(caseData, b.dataset.arpRemove));
    else if (b.dataset.arpDoc) { const r = draftAutoRepairDoc(b.dataset.arpDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.arpOpen) { wrap.closest("dialog")?.close(); ({ card: () => openBillingDispute?.(), smallclaims: () => openSmallClaims?.(), dealer: () => openCarDealer?.() })[b.dataset.arpOpen]?.(); }
  });
  await openDialog({ title: "Auto repair shop dispute", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
