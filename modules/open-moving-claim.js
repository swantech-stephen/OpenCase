// Function Module: Moving company claims (#900). The mover, the shipment, items, the claim's clock and the
// estimate, with drafts. Logic in moving-claim.js.
window.mvcEsc = function mvcEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the written claim ("claim"), a follow-up ("followup"), the FMCSA complaint summary ("complaint") or an arbitration request ("arbitration") */
window.draftMovingClaimDoc = function draftMovingClaimDoc(which = "claim") {
  const M = MovingClaim;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "claim" ? ["Written claim to the moving company", M.claimHtml(caseData, { name })]
    : which === "followup" ? ["Follow-up on the moving claim", M.followupHtml(caseData, { name })]
    : which === "complaint" ? ["FMCSA complaint summary", M.complaintHtml(caseData, { name })]
    : which === "arbitration" ? ["Request for arbitration of the moving claim", M.arbitrationHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is claim, followup, complaint or arbitration." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderMovingClaim = function renderMovingClaim(wrap) {
  const M = MovingClaim, e = mvcEsc, t = M.read(caseData), d = M.dates(caseData), tot = M.totals(caseData), s = M.stage(caseData);
  const cents = k => (t[k] ? (t[k] / 100).toFixed(2) : "");
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="decimal"' : ""} class="field-input" data-mvc="${k}" value="${e(type === "num" ? cents(k) : t[k])}"></label>`;
  const sel = (k, label, map) => `<label>${label} <select class="field-input" data-mvc="${k}"><option value="">—</option>${Object.entries(map).map(([o, l]) => `<option value="${o}"${t[k] === o ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <p class="mvc-stage${["no-ack", "late"].includes(s.stage) ? " is-late" : ""}">${e(s.text)}</p>
    <h4 class="mvc-first">The mover and the shipment</h4>
    <div class="mvc-checks"><label class="mvc-check"><input type="checkbox" data-mvc="interstate"${t.interstate ? " checked" : ""}> The move crossed state lines</label></div>
    <div class="mvc-grid">
      ${inp("mover", "Moving company")}${inp("usdot", "USDOT number")}${inp("mc", "MC number")}${inp("bolNumber", "Bill of lading number")}
      ${inp("pickupOn", "Picked up", "date")}${inp("deliveredOn", "Delivered", "date")}${sel("valuation", "Valuation on the bill of lading", M.VALUATION)}</div>
    <h4>The estimate and the delivery charge</h4>
    <div class="mvc-grid">${sel("estimateKind", "Estimate", M.ESTIMATE)}${inp("estimate", "Estimate ($)", "num")}${inp("demanded", "Demanded at delivery ($)", "num")}</div>
    <h4>Lost and damaged items</h4>
    ${tot.rows.length ? `<table class="mvc-table"><thead><tr><th>Item</th><th>Weight</th><th>Full value</th><th>Released</th><th></th></tr></thead><tbody>${tot.rows.map(r => `<tr><td>${e(r.what)} <small>(${r.kind === "lost" ? "lost" : "damaged"})</small></td><td>${r.pounds ? `${e(r.pounds)} lb` : "—"}</td><td class="mvc-num">${e(M.money(r.full))}</td><td class="mvc-num">${r.pounds ? e(M.money(r.released)) : "—"}</td><td><button type="button" class="btn btn-sm" data-mvc-remove="${e(r.id)}" aria-label="Remove ${e(r.what)}">Remove</button></td></tr>`).join("")}</tbody></table>
      <p class="mvc-total">Claim: <strong>${e(M.money(tot.claim))}</strong>${t.valuation === "released" ? ` <small>(${e(M.money(tot.full))} at full value)</small>` : ""}</p>` : ""}
    <div class="mvc-add">
      <input class="field-input mvc-span" data-new="what" placeholder="Item (for example, oak dresser)" aria-label="Item">
      <select class="field-input" data-new="kind" aria-label="Lost or damaged"><option value="damaged">Damaged</option><option value="lost">Lost</option></select>
      <input class="field-input" inputmode="decimal" data-new="value" placeholder="Value ($)" aria-label="Item value">
      <input class="field-input" inputmode="decimal" data-new="repair" placeholder="Repair cost ($)" aria-label="Repair cost">
      <input class="field-input" inputmode="decimal" data-new="pounds" placeholder="Weight (lb)" aria-label="Weight in pounds">
      <button type="button" class="btn" data-mvc-add>Add item</button></div>
    <h4>The claim</h4>
    <div class="mvc-grid">${inp("claimFiledOn", "Claim filed", "date")}${inp("acknowledgedOn", "Mover acknowledged", "date")}${inp("decidedOn", "Mover decided", "date")}${sel("decision", "Decision", M.DECISION)}${t.decision === "offer" ? inp("offer", "Offer ($)", "num") : ""}</div>
    <div class="mvc-actions">
      <button type="button" class="btn${s.stage === "file" ? " btn-primary" : ""}" data-mvc-doc="claim">Draft: written claim</button>
      <button type="button" class="btn${["no-ack", "late"].includes(s.stage) ? " btn-primary" : ""}" data-mvc-doc="followup">Draft: follow-up</button>
      <button type="button" class="btn" data-mvc-doc="complaint">Draft: FMCSA complaint</button>
      <button type="button" class="btn" data-mvc-doc="arbitration">Draft: arbitration request</button></div>
    <div class="mvc-links">
      <button type="button" class="btn-link" data-mvc-open="card">Card charge dispute</button>
      <button type="button" class="btn-link" data-mvc-open="smallclaims">Small claims</button></div>
    <div class="mvc-warn">${M.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openMovingClaim = async function openMovingClaim() {
  const M = MovingClaim, wrap = document.createElement("div");
  wrap.className = "moving-claim";
  const draw = () => renderMovingClaim(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => { const x = ev.target; if (x.dataset.mvc) done(M.set(caseData, { [x.dataset.mvc]: x.type === "checkbox" ? x.checked : x.value })); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("mvcAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".mvc-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(M.addItem(caseData, f)); }
    else if (b.dataset.mvcRemove) done(M.removeItem(caseData, b.dataset.mvcRemove));
    else if (b.dataset.mvcDoc) { const r = draftMovingClaimDoc(b.dataset.mvcDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.mvcOpen) { wrap.closest("dialog")?.close(); b.dataset.mvcOpen === "card" ? openBillingDispute?.() : openSmallClaims?.(); }
  });
  await openDialog({ title: "Moving company claim", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
