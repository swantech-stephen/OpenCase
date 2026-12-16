// Function Module: openSettlement, makeDemandLetter, makeMediationStatement (issue #175)
// The settlement log (offers and counteroffers) and two drafts built from the case: a demand letter and a
// confidential mediation statement. The logic is in settlement.js.
window.openSettlement = async function openSettlement() {
  const wrap = document.createElement("div");
  wrap.className = "settle";
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const D = Damages;
  const draw = () => {
    const list = Settlement.offers(caseData);
    const s = Settlement.standing(caseData);
    const total = D.totals(caseData, today).total;
    wrap.innerHTML = `
      <div class="settle-form" role="group" aria-label="New offer">
        <label>Date <input type="date" class="field-input" name="date" value="${today}"></label>
        <label>From <select class="field-input" name="from"><option value="us">Us</option><option value="them">Them</option></select></label>
        <label>Amount <input class="field-input" name="amount" inputmode="decimal" placeholder="$25,000"></label>
        <label class="settle-terms">Terms <input class="field-input" name="terms" placeholder="For example: mutual release, 30 days to pay"></label>
        <button type="button" class="btn" data-add>Add offer</button>
      </div>
      ${list.length ? `<table class="settle-table"><thead><tr><th>Date</th><th>From</th><th>Amount</th><th>Terms</th><th></th></tr></thead><tbody>
        ${list.map(o => `<tr data-offer="${esc(o.id)}"><td>${esc(o.date)}</td><td>${o.from === "us" ? "Us" : "Them"}</td><td class="num">${D.money(o.amount)}</td><td>${esc(o.terms)}</td><td><button type="button" class="btn-action btn-danger" data-delete aria-label="Delete offer">✕</button></td></tr>`).join("")}
      </tbody></table>
      ${s.gap != null ? `<p class="settle-gap">Our last offer ${D.money(s.ours.amount)} · theirs ${D.money(s.theirs.amount)} · gap <strong>${D.money(s.gap)}</strong></p>` : ""}` : `<p class="panel-hint">No offers logged yet.</p>`}
      <fieldset class="settle-drafts"><legend>Drafts</legend>
        <label>Demand <input class="field-input" name="demand" value="${total ? D.money(total) : ""}" placeholder="$25,000"></label>
        <label>Respond by <input type="date" class="field-input" name="deadline"></label>
        <button type="button" class="btn btn-primary" data-demand>Draft demand letter</button>
        <button type="button" class="btn" data-mediation>Draft mediation statement</button>
        <button type="button" class="btn" onclick="openNegotiation()">Practice negotiating</button>
        <button type="button" class="btn" data-agreement>Settlement agreement</button>
      </fieldset>`;
  };
  // The dialog wraps its content in a form, so this is a plain group: a nested <form> would be dropped on redraw
  const add = () => {
    const f = {};
    wrap.querySelectorAll(".settle-form [name]").forEach(el => { f[el.name] = el; });
    if (!D.parseAmount(f.amount.value)) { notify("Enter the amount offered.", "info"); return; }
    Settlement.addOffer(caseData, { date: f.date.value, from: f.from.value, amount: f.amount.value, terms: f.terms.value });
    saveCaseState();
    draw();
  };
  wrap.addEventListener("keydown", ev => {
    if (ev.key === "Enter" && ev.target.closest(".settle-form input")) { ev.preventDefault(); add(); }
  });
  wrap.addEventListener("click", ev => {
    if (ev.target.closest("[data-add]")) add();
    else if (ev.target.closest("[data-delete]")) { Settlement.removeOffer(caseData, ev.target.closest("[data-offer]").dataset.offer); saveCaseState(); draw(); }
    else if (ev.target.closest("[data-demand]")) {
      makeDemandLetter({ amount: D.parseAmount(wrap.querySelector('[name="demand"]').value), deadline: wrap.querySelector('[name="deadline"]').value });
      wrap.closest("dialog")?.close();
    } else if (ev.target.closest("[data-agreement]")) { wrap.closest("dialog")?.close(); openSettlementAgreement(); }
    else if (ev.target.closest("[data-mediation]")) { makeMediationStatement(); wrap.closest("dialog")?.close(); }
  });
  draw();
  await openDialog({ title: "Settlement", content: wrap, actions: [{ label: "Close", value: "close" }] });
};

const settlementStyle = "font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;";
const settlementSections = (today) => {
  const facts = Settlement.facts(caseData);
  const claims = Settlement.liability(caseData);
  const dmg = Settlement.damagesSummary(caseData, today);
  const factsHtml = facts.length ? `<ol>${facts.map(f => `<li>${f.date ? `${esc(f.date)}: ` : ""}${esc(f.text)}${f.status === "Admitted" ? " <em>(admitted)</em>" : ""}</li>`).join("")}</ol>` : "<p>[Summarize the facts.]</p>";
  const damagesHtml = dmg.lines.length ? Damages.scheduleHtml(caseData, { today }) : "<p>[Itemize the damages.]</p>";
  return { facts, claims, dmg, factsHtml, damagesHtml };
};

/** A demand letter to opposing counsel, as a draft. amount is in cents (as in damages.js). */
window.makeDemandLetter = function makeDemandLetter({ amount = 0, deadline = "" } = {}) {
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ctx = getDocumentContext();
  const { claims, dmg, factsHtml, damagesHtml } = settlementSections(today);
  const demand = amount || dmg.totals.total;
  const liabilityHtml = claims.length ? claims.map(c => `<p><strong>${esc(c.label)}${c.title ? ` – ${esc(c.title)}` : ""}.</strong> ${c.strengths.length
    ? c.strengths.map(s => `${esc(s.text)}${s.status === "admitted" ? " (admitted)" : ""}${s.proof.length ? ` – see ${esc(s.proof.join("; "))}` : ""}.`).join(" ")
    : "[State why the claim succeeds.]"}</p>`).join("") : "<p>[State the claims.]</p>";
  const html = `<div data-template="demand-letter" style="${settlementStyle}">
    <p>${esc(today)}</p>
    <p>[Opposing counsel]<br>[Address]</p>
    <p><strong>CONFIDENTIAL SETTLEMENT COMMUNICATION – for settlement purposes only and inadmissible under the rules of evidence governing compromise offers</strong></p>
    <p><strong>Re:</strong> ${esc(ctx.plaintiff || "[Plaintiff]")} v. ${esc(ctx.defendant || "[Defendant]")}${ctx.caseNo ? `, Case No. ${esc(ctx.caseNo)}` : ""}</p>
    <p>Dear Counsel:</p>
    <p>We write on behalf of ${esc(ctx.activeParty || ctx.activeRole)} to resolve this matter without further litigation.</p>
    <h3>Facts</h3>${factsHtml}
    <h3>Liability</h3>${liabilityHtml}
    <h3>Damages</h3>${damagesHtml}
    <h3>Demand</h3>
    <p>${esc(ctx.activeParty || ctx.activeRole)} will resolve all claims for <strong>${Damages.money(demand)}</strong>${deadline ? `. This offer remains open until ${esc(deadline)}, after which it is withdrawn without further notice` : ""}.</p>
    <p>Sincerely,</p><p>[Name]</p>
  </div>`;
  createDraft("demand-letter", "Settlement Demand Letter", html);
  notify("Drafted the demand letter.", "success");
};

/** A confidential mediation statement for the mediator, as a draft. */
window.makeMediationStatement = function makeMediationStatement() {
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const { claims, dmg, factsHtml, damagesHtml } = settlementSections(today);
  const title = "CONFIDENTIAL MEDIATION STATEMENT";
  const offers = Settlement.offers(caseData);
  const strengths = claims.map(c => `<p><strong>${esc(c.label)}${c.title ? ` – ${esc(c.title)}` : ""}</strong></p>${c.strengths.length
    ? `<ul>${c.strengths.map(s => `<li>${esc(s.text)} (${s.status})${s.proof.length ? ` – ${esc(s.proof.join("; "))}` : ""}</li>`).join("")}</ul>` : "<p>[No proven elements yet.]</p>"}`).join("");
  const weak = claims.flatMap(c => c.weaknesses.map(w => ({ ...w, claim: c.label })));
  const weakHtml = weak.length ? `<ul>${weak.map(w => `<li><strong>${esc(w.claim)}:</strong> ${esc(w.text)} – ${w.status === "disputed" ? "disputed" : "no proof yet"}${w.against.length ? ` (against: ${esc(w.against.join("; "))})` : ""}. ${esc(w.advice)}</li>`).join("")}</ul>` : "<p>No element is disputed or unproven on the proof chart.</p>";
  const offersHtml = offers.length ? `<ul>${offers.map(o => `<li>${esc(o.date)}: ${o.from === "us" ? esc(ctx.activeRole) : esc(ctx.opposingRole)} offered ${Damages.money(o.amount)}${o.terms ? ` (${esc(o.terms)})` : ""}</li>`).join("")}</ul>` : "<p>No offers have been exchanged.</p>";
  const html = `<div data-template="mediation-statement" style="${settlementStyle}">
    ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}
    <p><em>Submitted to the mediator only. Not for filing and not to be shared with the other side.</em></p>
    <h3>Facts</h3>${factsHtml}
    <h3>Strengths of our claims</h3>${strengths || "<p>[State the claims.]</p>"}
    <h3>Risks and open issues</h3>${weakHtml}
    <h3>Damages</h3>${damagesHtml}
    <h3>Settlement history</h3>${offersHtml}
    <p>Total damages claimed: <strong>${Damages.money(dmg.totals.total)}</strong>.</p>
  </div>`;
  createDraft("mediation-statement", "Confidential Mediation Statement", html);
  notify("Drafted the mediation statement.", "success");
};
