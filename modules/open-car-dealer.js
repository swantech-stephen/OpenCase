// Function Module: Car dealer problems. The car and the deal, what went wrong, contacts with the dealer, the rules that
// often apply and drafts. Logic in car-dealer.js.
window.cdlEsc = function cdlEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the demand to the dealer ("demand"), the Holder Rule letter to the lender ("lender") or the complaint summary ("complaint") */
window.draftCarDealerDoc = function draftCarDealerDoc(which = "demand") {
  const D = CarDealer;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "demand" ? ["Demand to the car dealer", D.demandHtml(caseData, { name })]
    : which === "lender" ? ["Letter to the lender: claims against the dealer", D.lenderHtml(caseData, { name })]
    : which === "complaint" ? ["Car dealer complaint summary", D.complaintHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is demand, lender or complaint." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderCarDealer = function renderCarDealer(wrap) {
  const D = CarDealer, e = cdlEsc, t = D.read(caseData), d = D.dates(caseData), has = k => t.problems.includes(k);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-cdl="${k}" value="${e(type === "num" ? (t[k] ? (k === "price" ? (t[k] / 100).toFixed(2) : t[k]) : "") : t[k])}"></label>`;
  wrap.innerHTML = `
    <h4 class="cdl-first">What went wrong</h4>
    <div class="cdl-problems">${Object.entries(D.PROBLEMS).map(([k, v]) => `<label><input type="checkbox" data-cdl-problem="${k}"${has(k) ? " checked" : ""}> ${e(v)}</label>`).join("")}</div>
    <h4>The car and the deal</h4>
    <div class="cdl-grid">${inp("dealer", "Dealer")}${inp("address", "Dealer address")}${inp("state", "State (two letters)")}${inp("car", "Year, make and model")}${inp("vin", "VIN")}
      ${inp("boughtOn", "Bought on", "date")}${inp("price", "Price ($)", "num")}
      <label>Buyers Guide on the window <select class="field-input" data-cdl="buyersGuide"><option value="">—</option>${Object.entries(D.GUIDE).map(([o, l]) => `<option value="${o}"${t.buyersGuide === o ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      <label class="cdl-check"><input type="checkbox" data-cdl="financed"${t.financed ? " checked" : ""}> Financed through the dealer</label>
      ${t.financed ? inp("lender", "Lender") : ""}
      ${has("title") ? inp("titleReceivedOn", "Title received", "date") : ""}
      ${has("odometer") ? `${inp("odometerStated", "Miles on the paperwork", "num")}${inp("odometerActual", "Miles the records show", "num")}${inp("discoveredOn", "Found out on", "date")}` : ""}
      ${inp("demandSentOn", "Demand sent", "date")}</div>
    <div class="cdl-info">${d.milesOff ? `<p class="field-hint">${e(d.milesOff.toLocaleString("en-US"))} miles more than the paperwork said.</p>` : ""}
    ${d.titleFollowUp || d.odometerBy || d.demandAnswerBy ? `<ul class="cdl-dates">${d.titleFollowUp ? `<li>Follow up on the title by <strong>${e(d.titleFollowUp)}</strong></li>` : ""}${d.odometerBy ? `<li>Odometer Act limit about <strong>${e(d.odometerBy)}</strong></li>` : ""}${d.demandAnswerBy ? `<li>Dealer's answer due <strong>${e(d.demandAnswerBy)}</strong></li>` : ""}</ul>` : ""}</div>
    <h4>Contacts with the dealer</h4>
    ${t.events.length ? `<ul class="cdl-list">${t.events.map(x => `<li>${e(x.date)} · ${e(D.EVENT[x.kind])}${x.who ? ` · ${e(x.who)}` : ""}${x.said ? ` · ${e(x.said)}` : ""} <button type="button" class="btn btn-sm" data-cdl-remove="${e(x.id)}" aria-label="Remove contact on ${e(x.date)}">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="cdl-add">
      <input type="date" class="field-input" data-new="date" aria-label="Contact date">
      <select class="field-input" data-new="kind" aria-label="How">${Object.entries(D.EVENT).map(([k, v]) => `<option value="${k}">${e(v)}</option>`).join("")}</select>
      <input class="field-input" data-new="who" placeholder="Who" aria-label="Who">
      <input class="field-input" data-new="said" placeholder="What they said" aria-label="What they said">
      <button type="button" class="btn" data-cdl-add>Add contact</button></div>
    <div class="cdl-actions">
      <button type="button" class="btn btn-primary" data-cdl-doc="demand">Draft: demand to the dealer</button>
      ${t.financed ? '<button type="button" class="btn" data-cdl-doc="lender">Draft: letter to the lender</button>' : ""}
      <button type="button" class="btn" data-cdl-doc="complaint">Draft: complaint</button></div>
    <div class="cdl-links">
      <button type="button" class="btn-link" data-cdl-open="lemon">Vehicle repairs and lemon law</button>
      <button type="button" class="btn-link" data-cdl-open="card">Card charge dispute</button>
      <button type="button" class="btn-link" data-cdl-open="smallclaims">Small claims</button></div>
    <div class="cdl-warn">${D.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openCarDealer = async function openCarDealer() {
  const D = CarDealer, wrap = document.createElement("div");
  wrap.className = "car-dealer";
  const draw = () => renderCarDealer(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    // A typed field: refresh only the dates and warnings, so the field being typed into next isn't replaced
    const fresh = document.createElement("div"); renderCarDealer(fresh);
    ["cdl-info", "cdl-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  // Keep what's typed as it's typed, so a redraw from another field (a list or a checkbox) never drops it
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.dataset.cdl && x.tagName === "INPUT" && x.type !== "checkbox" && x.type !== "date") CarDealer.set(caseData, { [x.dataset.cdl]: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.cdlProblem) done(D.toggleProblem(caseData, x.dataset.cdlProblem, x.checked));
    else if (x.dataset.cdl) done(D.set(caseData, { [x.dataset.cdl]: x.type === "checkbox" ? x.checked : x.value }), x.tagName !== "INPUT" || x.type === "checkbox");
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("cdlAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".cdl-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(D.addEvent(caseData, f)); }
    else if (b.dataset.cdlRemove) done(D.removeEvent(caseData, b.dataset.cdlRemove));
    else if (b.dataset.cdlDoc) { const r = draftCarDealerDoc(b.dataset.cdlDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.cdlOpen) { wrap.closest("dialog")?.close(); ({ lemon: () => openVehicleClaim?.(), card: () => openBillingDispute?.(), smallclaims: () => openSmallClaims?.() })[b.dataset.cdlOpen]?.(); }
  });
  await openDialog({ title: "Car dealer problems", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
