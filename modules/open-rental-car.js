// Function Module: Rental car company says I damaged the car (#922). The rental, the return, coverage, each charge
// and drafts. Logic in rental-car.js.
window.rntEsc = function rntEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the dispute with a document request ("dispute") or the notice to the card's rental benefit ("benefit") */
window.draftRentalCarDoc = function draftRentalCarDoc(which = "dispute") {
  const R = RentalCar;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "dispute" ? ["Dispute of rental car damage charges", R.disputeHtml(caseData, { name })]
    : which === "benefit" ? ["Notice of claim to the card's rental car benefit", R.benefitHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is dispute or benefit." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderRentalCar = function renderRentalCar(wrap) {
  const R = RentalCar, e = rntEsc, t = R.read(caseData), s = R.totals(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-rnt="${k}" value="${e(t[k])}"></label>`;
  const chk = (k, label) => `<label class="rnt-check"><input type="checkbox" data-rnt="${k}"${t[k] ? " checked" : ""}> ${label}</label>`;
  wrap.innerHTML = `
    <h4 class="rnt-first">The rental</h4>
    <div class="rnt-grid">${inp("company", "Rental company")}${inp("location", "Location")}${inp("agreement", "Agreement number")}${inp("state", "State (two letters)")}
      ${inp("pickedUpOn", "Picked up", "date")}${inp("returnedOn", "Returned", "date")}
      <label>How I returned it <select class="field-input" data-rnt="returnedHow">${Object.entries(R.RETURNS).map(([k, v]) => `<option value="${k}"${t.returnedHow === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      ${inp("billedOn", "Damage bill dated", "date")}${inp("chargedOn", "Charged to my card", "date")}${inp("disputedOn", "Card dispute sent", "date")}${inp("benefitClaimOn", "Card benefit claim opened", "date")}</div>
    <div class="rnt-checks">${chk("photosOut", "I have photos from pick-up")}${chk("photosIn", "I have photos from return")}${chk("waiver", "I bought the company's damage waiver")}${chk("ownPolicy", "My own auto insurance may cover rentals")}${chk("cardBenefit", "I paid with a card that has a rental car benefit")}</div>
    <h4>What they're charging</h4>
    <div class="rnt-info">${s.billed ? `<div class="rnt-totals"><span>Billed <strong>${e(R.money(s.billed))}</strong></span><span>I agree <strong>${e(R.money(s.agreed))}</strong></span>${s.disputed ? `<span>Disputed <strong>${e(R.money(s.disputed))}</strong></span>` : ""}</div>` : ""}</div>
    ${t.charges.length ? `<table class="rnt-lines"><thead><tr><th>Charge</th><th>Amount</th><th>I agree</th><th></th></tr></thead><tbody>${t.charges.map(x => `<tr class="${x.agree ? "" : "rnt-disputed"}"><td>${e(R.KINDS[x.kind].label)}${x.desc ? ` · ${e(x.desc)}` : ""}</td><td class="rnt-amt">${e(R.money(x.amount))}</td><td>${x.agree ? "Yes" : "No"}</td><td><button type="button" class="btn btn-sm" data-rnt-remove="${e(x.id)}" aria-label="Remove ${e(R.KINDS[x.kind].label)}">Remove</button></td></tr>`).join("")}</tbody></table>` : ""}
    <div class="rnt-add">
      <select class="field-input" data-charge="kind" aria-label="Kind of charge">${Object.entries(R.KINDS).map(([k, v]) => `<option value="${k}">${e(v.label)}</option>`).join("")}</select>
      <input class="field-input" data-charge="desc" placeholder="Details: bumper, 6 days" aria-label="Charge details">
      <input class="field-input" data-charge="amount" inputmode="decimal" placeholder="Amount ($)" aria-label="Charge amount">
      <label class="rnt-check"><input type="checkbox" data-charge="agree"> I agree I owe this</label>
      <button type="button" class="btn" data-rnt-add-charge>Add charge</button></div>
    <div class="rnt-actions">
      <button type="button" class="btn btn-primary" data-rnt-doc="dispute">Draft: dispute and ask for their records</button>
      <button type="button" class="btn" data-rnt-doc="benefit">Draft: notice to the card's rental benefit</button></div>
    <div class="rnt-links">
      <button type="button" class="btn-link" data-rnt-open="card">Card charge dispute</button>
      <button type="button" class="btn-link" data-rnt-open="insurance">Insurance claim</button>
      <button type="button" class="btn-link" data-rnt-open="smallclaims">Small claims</button></div>
    <div class="rnt-warn">${R.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openRentalCar = async function openRentalCar() {
  const R = RentalCar, wrap = document.createElement("div");
  wrap.className = "rental-car";
  const draw = () => renderRentalCar(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    const fresh = document.createElement("div"); renderRentalCar(fresh);
    ["rnt-info", "rnt-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.dataset.rnt && x.tagName === "INPUT" && x.type !== "checkbox" && x.type !== "date") R.set(caseData, { [x.dataset.rnt]: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.rnt) done(R.set(caseData, { [x.dataset.rnt]: x.type === "checkbox" ? x.checked : x.value }), x.tagName !== "INPUT" || x.type === "checkbox");
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("rntAddCharge" in b.dataset) { const f = {}; wrap.querySelectorAll(".rnt-add [data-charge]").forEach(i => { f[i.dataset.charge] = i.type === "checkbox" ? i.checked : i.value; }); done(R.addCharge(caseData, f)); }
    else if (b.dataset.rntRemove) done(R.removeCharge(caseData, b.dataset.rntRemove));
    else if (b.dataset.rntDoc) { const r = draftRentalCarDoc(b.dataset.rntDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.rntOpen) { wrap.closest("dialog")?.close(); ({ card: () => openBillingDispute?.(), insurance: () => openInsuranceClaim?.(), smallclaims: () => openSmallClaims?.() })[b.dataset.rntOpen]?.(); }
  });
  await openDialog({ title: "Rental car damage claim", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
