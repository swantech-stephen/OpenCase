// Function Module: Hold off collection during an appeal (#683). Case → Stay during appeal: the judgment, when the
// automatic pause ends, a bond estimate, and the motion to stay (or, for the winner, the motion to require a bond).
window.saEsc = function saEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.saLaw = function saLaw() { return String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"); };

/** Drafts the motion for this side; returns { title } or { error } */
window.draftStayMotion = function draftStayMotion() {
  const s = StayAppeal.state(caseData);
  if (!s.judgmentOn || !s.amount) return { error: "Enter the judgment date and amount first." };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  const creditor = s.side === "creditor";
  const t = creditor ? "MOTION TO REQUIRE SUPERSEDEAS BOND" : "MOTION TO STAY EXECUTION PENDING APPEAL";
  const title = creditor ? "Motion to require a bond" : "Motion to stay pending appeal";
  createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${StayAppeal.motionHtml(caseData, { law: saLaw(), role: ctx.activeRole || "Plaintiff" })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title };
};

window.renderStayAppeal = function renderStayAppeal(wrap) {
  const s = StayAppeal.state(caseData), law = saLaw(), b = StayAppeal.bondEstimate(caseData), ends = StayAppeal.autoStayEnds(caseData, { law });
  const fmt = d => (d ? DiscoveryResponse.formatDate(d) || d : "");
  const dollars = c => (c ? (c / 100).toFixed(2) : "");
  const debtor = s.side !== "creditor";
  const ga = law.toUpperCase() === "GA";
  wrap.innerHTML = `
    <p class="field-hint">An appeal doesn't stop collection of a money judgment by itself. After a short automatic pause, the winner can collect unless the court approves a stay, usually with a bond.</p>
    <fieldset class="sa-side"><legend>Which side are you on?</legend>
      <label><input type="radio" name="sa-side" value="debtor"${debtor ? " checked" : ""}> I owe the judgment and am appealing</label>
      <label><input type="radio" name="sa-side" value="creditor"${!debtor ? " checked" : ""}> I won the judgment</label>
    </fieldset>
    <div class="sa-fields">
      <label>Judgment entered on <input class="field-input" type="date" data-sa="judgmentOn" value="${saEsc(s.judgmentOn || "")}"></label>
      <label>Judgment amount ($) <input class="field-input" inputmode="decimal" data-sa="amount" value="${saEsc(dollars(s.amount))}"></label>
      <label>Costs ($) <input class="field-input" inputmode="decimal" data-sa="costs" value="${saEsc(dollars(s.costs))}"></label>
      <label>Interest rate (% a year) <input class="field-input" inputmode="decimal" data-sa="rate" value="${saEsc(s.rate ?? "")}"></label>
      <label>Expected length of appeal (months) <input class="field-input" type="number" min="1" max="60" data-sa="months" value="${saEsc(s.months)}"></label>
      ${ga ? `<label>Trial court costs paid on <input class="field-input" type="date" data-sa="costsPaidOn" value="${saEsc(s.costsPaidOn || "")}"></label>` : ""}
      <label>Motion filed on <input class="field-input" type="date" data-sa="movedOn" value="${saEsc(s.movedOn || "")}"></label>
      <label>Bond approved on <input class="field-input" type="date" data-sa="bondPostedOn" value="${saEsc(s.bondPostedOn || "")}"></label>
    </div>
    ${ends ? `<p class="sa-due">Automatic pause on collection ends <strong>${saEsc(fmt(ends))}</strong></p>` : ""}
    ${b.amount ? `<table class="sa-bond"><caption>Bond estimate</caption><tbody>
      <tr><td>Judgment</td><td>${saEsc(StayAppeal.money(b.amount))}</td></tr>
      <tr><td>Interest, ${saEsc(b.months)} months at ${saEsc(b.rate)}%</td><td>${saEsc(StayAppeal.money(b.interest))}</td></tr>
      <tr><td>Costs</td><td>${saEsc(StayAppeal.money(b.costs))}</td></tr>
      <tr class="sa-total"><td>Total</td><td>${saEsc(StayAppeal.money(b.total))}</td></tr></tbody></table>
      <p class="field-hint">Some courts set the bond by local rule (often 110% to 125% of the judgment). Check yours.</p>` : ""}
    ${debtor ? `<fieldset class="sa-security"><legend>What you'll offer</legend>
      <label><input type="radio" name="sa-security" value="bond"${s.security === "bond" ? " checked" : ""}> A supersedeas bond</label>
      <label><input type="radio" name="sa-security" value="other"${s.security === "other" ? " checked" : ""}> Other security (a lien, a deposit)</label>
      <label><input type="radio" name="sa-security" value="none"${s.security === "none" ? " checked" : ""}> Ask for a stay without a bond</label>
    </fieldset>
    ${s.security !== "bond" ? `<label class="sa-block">${s.security === "other" ? "The security you offer" : "Why no bond is needed"} (one per line) <textarea class="field-input" rows="3" data-sa="reasons">${saEsc(s.reasons.join("\n"))}</textarea></label>
      ${s.security === "none" ? `<details class="sa-hints"><summary>Reasons courts have accepted</summary><ul>${StayAppeal.NO_BOND_REASONS.map(r => `<li>${saEsc(r)}</li>`).join("")}</ul></details>` : ""}` : ""}` : ""}
    ${StayAppeal.warnings(caseData, { law }).map(w => `<p class="field-hint sa-warn">${saEsc(w)}</p>`).join("")}
    <div class="sa-actions"><button type="button" class="btn btn-primary" data-sa-draft>${debtor ? "Draft motion to stay" : "Draft motion to require a bond"}</button></div>
    <p class="field-hint">Check your court's rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openStayAppeal = async function openStayAppeal() {
  const wrap = document.createElement("div");
  wrap.className = "stay-appeal";
  const draw = () => renderStayAppeal(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.name === "sa-side") StayAppeal.set(caseData, { side: t.value });
    else if (t.name === "sa-security") StayAppeal.set(caseData, { security: t.value });
    else if (t.dataset.sa) StayAppeal.set(caseData, { [t.dataset.sa]: t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    if (!ev.target.closest("[data-sa-draft]")) return;
    const out = draftStayMotion();
    notify(out.error || `Drafted the ${out.title.toLowerCase()}.`, out.error ? "error" : "success");
  });
  await openDialog({ title: "Stay during appeal", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
