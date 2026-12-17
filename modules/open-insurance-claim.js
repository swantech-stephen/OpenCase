// Function Module: Insurance claim (#786). The policy and adjuster, a contact log with follow-ups, offers (kept in
// Settlement), and a demand letter built from Damages. Logic in insurance-claim.js.
window.icEsc = function icEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.icDate = function icDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }) : ""; };

/** Drafts the demand letter; returns { title } or { error } */
window.draftInsuranceDemand = function draftInsuranceDemand() {
  const s = InsuranceClaim.read(caseData);
  if (!s.insurer) return { error: "Enter the insurance company first." };
  if (!s.demandAmount && !InsuranceClaim.damages(caseData).principal) return { error: "Add your losses in Damages, or enter the amount to demand." };
  const ctx = getDocumentContext(), title = `Demand to ${s.insurer}`;
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${InsuranceClaim.demandHtml(caseData, { name: ctx.activeParty || "" })}</div>`);
  saveCaseState();
  return { title };
};

/** Logs an offer from the insurer (or a counteroffer) in Settlement */
window.logInsuranceOffer = function logInsuranceOffer({ date, from = "them", amount, terms = "" } = {}) {
  const s = InsuranceClaim.read(caseData);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return { error: "When was the offer? (YYYY-MM-DD)" };
  const o = Settlement.addOffer(caseData, { date, from, amount: String(amount || ""), terms: `${s.insurer ? `${s.insurer}: ` : "Insurance: "}${terms}`.trim() });
  if (!o.amount) { Settlement.removeOffer(caseData, o.id); return { error: "Enter the amount." }; }
  return { offer: o };
};

window.renderInsuranceClaim = function renderInsuranceClaim(wrap) {
  const I = InsuranceClaim, e = icEsc, s = I.read(caseData), dmg = I.damages(caseData);
  const amt = c => (c ? (c / 100).toFixed(2) : "");
  const prefix = `${s.insurer || "Insurance"}:`, offers = Settlement.offers(caseData).filter(o => String(o.terms || "").startsWith(prefix));
  wrap.innerHTML = `
    <p class="field-hint">Dealing with an insurance company after an accident or damage? Keep the claim details, write down every call, and send a demand with your losses and proof.</p>
    <div class="ic-grid">
      <label>Insurance company <input class="field-input" data-ic="insurer" value="${e(s.insurer || "")}"></label>
      <label>Whose policy <select class="field-input" data-ic="whose"><option value="">Choose</option><option value="mine"${s.whose === "mine" ? " selected" : ""}>Mine</option><option value="theirs"${s.whose === "theirs" ? " selected" : ""}>The other person's</option></select></label>
      <label>What happened <select class="field-input" data-ic="kind"><option value="">Choose</option>${Object.entries(I.KINDS).map(([k, l]) => `<option value="${k}"${k === s.kind ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>
      <label>Date of loss <input type="date" class="field-input" data-ic="lossOn" value="${e(s.lossOn || "")}"></label>
      <label>Claim number <input class="field-input" data-ic="claimNumber" value="${e(s.claimNumber || "")}"></label>
      <label>Policy number <input class="field-input" data-ic="policyNumber" value="${e(s.policyNumber || "")}"></label>
      <label>Adjuster <input class="field-input" data-ic="adjuster" value="${e(s.adjuster || "")}"></label>
      <label>Adjuster phone or email <input class="field-input" data-ic="adjusterContact" value="${e(s.adjusterContact || "")}"></label>
      <label>Policy limit (if known) <input class="field-input" data-ic="limit" inputmode="decimal" value="${e(amt(s.limit))}"></label>
    </div>
    <h3 class="ic-h">Contacts</h3>
    <ul class="ic-log">${s.contacts.map(c => `<li class="${c.followUpOn && !c.done ? "is-open" : ""}"><strong>${e(icDate(c.on))}</strong> ${e(I.HOW[c.how])}${c.who ? ` with ${e(c.who)}` : ""}: ${e(c.said)}${c.promised ? ` <em>Promised: ${e(c.promised)}</em>` : ""}${c.followUpOn ? ` <label><input type="checkbox" data-ic-done="${e(c.id)}"${c.done ? " checked" : ""}> followed up (due ${e(icDate(c.followUpOn))})</label>` : ""}</li>`).join("") || `<li class="field-hint">Write down each call, email or letter: who, what they said, and anything they promised.</li>`}</ul>
    <div class="ic-grid ic-add">
      <label>Date <input type="date" class="field-input" data-ic-new="on"></label>
      <label>How <select class="field-input" data-ic-new="how">${Object.entries(I.HOW).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select></label>
      <label>With <input class="field-input" data-ic-new="who"></label>
      <label class="ic-wide">What was said <input class="field-input" data-ic-new="said"></label>
      <label>They promised <input class="field-input" data-ic-new="promised" placeholder="Send the estimate by Friday"></label>
      <label>Follow up on <input type="date" class="field-input" data-ic-new="followUpOn"></label>
      <button type="button" class="btn" data-ic-log>Log contact</button>
    </div>
    <h3 class="ic-h">Demand and offers</h3>
    <p class="ic-dmg">Losses in Damages: <strong>${e(I.money(dmg.principal))}</strong> (${dmg.lines.length} item${dmg.lines.length === 1 ? "" : "s"}) <button type="button" class="btn btn-small" data-ic-open-damages>Open Damages</button></p>
    <div class="ic-grid">
      <label>Amount to demand <input class="field-input" data-ic="demandAmount" inputmode="decimal" value="${e(amt(s.demandAmount))}" placeholder="${e(amt(dmg.principal))}"></label>
      <label>Days to answer <input class="field-input" data-ic="demandDays" inputmode="numeric" value="${e(s.demandDays || 30)}"></label>
      <label>Demand sent <input type="date" class="field-input" data-ic="demandSentOn" value="${e(s.demandSentOn || "")}"></label>
    </div>
    <ul class="ic-offers">${offers.map(o => `<li>${e(icDate(o.date))} · ${o.from === "them" ? "Their offer" : "Our counter"} <strong>${e(I.money(o.amount))}</strong> ${e(o.terms.replace(/^[^:]*:\s*/, ""))}</li>`).join("") || ""}</ul>
    <div class="ic-grid ic-add">
      <label>Offer date <input type="date" class="field-input" data-ic-offer="date"></label>
      <label>From <select class="field-input" data-ic-offer="from"><option value="them">Insurer</option><option value="us">Me (counteroffer)</option></select></label>
      <label>Amount <input class="field-input" data-ic-offer="amount" inputmode="decimal"></label>
      <button type="button" class="btn" data-ic-add-offer>Log offer</button>
    </div>
    <div class="ic-warn">${I.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <div class="ic-actions"><button type="button" class="btn btn-primary" data-ic-draft>Draft the demand letter</button></div>
    <p class="field-hint">Insurance rules vary by state and policy. Information, not legal advice.</p>`;
};

window.openInsuranceClaim = async function openInsuranceClaim() {
  const wrap = document.createElement("div");
  wrap.className = "insurance-claim";
  const draw = () => renderInsuranceClaim(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.ic) { if (!t.value && ["whose", "kind", "demandDays"].includes(t.dataset.ic)) return; done(InsuranceClaim.set(caseData, { [t.dataset.ic]: t.value })); }
    else if (t.dataset.icDone) done(InsuranceClaim.markDone(caseData, t.dataset.icDone, t.checked));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-ic-log")) {
      const v = k => wrap.querySelector(`[data-ic-new="${k}"]`).value;
      done(InsuranceClaim.logContact(caseData, { on: v("on"), how: v("how"), who: v("who"), said: v("said"), promised: v("promised"), followUpOn: v("followUpOn") }));
    } else if (b.hasAttribute("data-ic-add-offer")) {
      const v = k => wrap.querySelector(`[data-ic-offer="${k}"]`).value;
      done(logInsuranceOffer({ date: v("date"), from: v("from"), amount: v("amount") }));
    } else if (b.hasAttribute("data-ic-open-damages")) {
      document.querySelector("dialog.app-dialog[open]")?.close();
      openDamages?.();
    } else if (b.hasAttribute("data-ic-draft")) {
      const r = draftInsuranceDemand();
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}".`, "success");
    }
  });
  await openDialog({ title: "Insurance claim", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
