// Function Module: Contractor dispute (#798). The contract, payments, how much was done, defects with estimates,
// lien waivers, the amount to claim (sent to Damages) and a demand letter. Logic in contractor-dispute.js.
window.cdEsc = function cdEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Keeps one Damages line equal to the claim; returns the amount in cents */
window.syncContractorDamages = function syncContractorDamages() {
  const C = ContractorDispute, c = C.read(caseData), t = C.totals(caseData), d = Damages.state(caseData);
  if (!caseData.contractorDispute) caseData.contractorDispute = {};
  const s = caseData.contractorDispute;
  const line = d.lines.find(l => l.id === c.damagesLineId);
  if (!t.claim) { if (line) d.lines = d.lines.filter(l => l !== line); s.damagesLineId = ""; return 0; }
  const description = `To finish and repair ${c.scope || "the work"}${c.contractor ? ` (${c.contractor})` : ""}`;
  if (line) Object.assign(line, { amount: t.claim, description, proposed: false });
  else s.damagesLineId = Damages.addLine(caseData, { category: "Repair and replacement", description, amount: t.claim }).id;
  return t.claim;
};

/** Drafts the demand letter; returns { title } or { error } */
window.draftContractorDemand = function draftContractorDemand() {
  const C = ContractorDispute;
  if (!C.read(caseData).contractor) return { error: "Enter the contractor's name first." };
  const ctx = getDocumentContext(), title = `Demand to ${C.read(caseData).contractor}`;
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${C.demandHtml(caseData, { me: ctx.activeParty || "" })}</div>`);
  saveCaseState();
  return { title };
};

window.renderContractorDispute = function renderContractorDispute(wrap) {
  const C = ContractorDispute, e = cdEsc, c = C.read(caseData), t = C.totals(caseData);
  const amt = v => (v == null ? "" : (v / 100).toFixed(2));
  const f = (k, label, attrs = "") => `<label>${e(label)} <input class="field-input" data-cd="${k}" value="${e(/^(price|completeCost)$/.test(k) ? amt(c[k]) : c[k] == null ? "" : c[k])}" ${attrs}></label>`;
  const rm = (list, id) => `<button type="button" class="btn btn-small" data-cd-del="${list}:${e(id)}" aria-label="Remove ${e(id)}">Remove</button>`;
  const exhibits = (caseData.exhibits || []).map((x, i) => ({ id: String(x.id || `EX-${i + 1}`), label: x.title || x.name || x.id || `Exhibit ${i + 1}` }));
  wrap.innerHTML = `
    <p class="field-hint">A contractor took money and didn't finish, or the work has to be redone. Keep the contract, every payment, photos of each defect and another contractor's estimate.</p>
    <p class="cd-total">Contract ${e(C.money(t.contract))} · paid ${e(C.money(t.paid))}${t.valueDone != null ? ` · work done worth about ${e(C.money(t.valueDone))}` : ""}${t.repairs ? ` · repairs ${e(C.money(t.repairs))}` : ""} · <strong>claim ${e(C.money(t.claim))}</strong>${t.basis ? ` <span class="field-hint">(${e(t.basis)})</span>` : ""}</p>
    <div class="cd-grid">
      ${f("contractor", "Contractor")}${f("license", "License number")}${f("contact", "Phone or email")}<label class="cd-wide">Address <input class="field-input" data-cd="address" value="${e(c.address)}"></label>
      <label class="cd-wide">The work <input class="field-input" data-cd="scope" value="${e(c.scope)}" placeholder="replace the roof"></label>
      ${f("contractOn", "Contract signed", 'type="date"')}${f("price", "Contract price", 'inputmode="decimal"')}${f("startOn", "Work started", 'type="date"')}${f("finishBy", "To finish by", 'type="date"')}
      ${f("stoppedOn", "Stopped work", 'type="date"')}${f("percentDone", "Percent done", 'inputmode="numeric"')}${f("completeCost", "Estimate to finish", 'inputmode="decimal"')}${f("estimator", "Estimate from")}
      ${f("demandSentOn", "Demand sent", 'type="date"')}${f("demandDays", "Days to answer", 'inputmode="numeric"')}
    </div>
    <h3 class="cd-h">Payments</h3>
    <ul class="cd-list">${c.payments.map(p => `<li>${e(p.on)} · ${e(C.money(p.amount))} · ${e(C.METHODS[p.method])}${p.note ? ` · ${e(p.note)}` : ""} ${rm("payments", p.id)}</li>`).join("") || `<li class="field-hint">None yet.</li>`}</ul>
    <div class="cd-grid cd-add">
      <label>Paid on <input type="date" class="field-input" data-cd-pay="on"></label>
      <label>Amount <input class="field-input" inputmode="decimal" data-cd-pay="amount"></label>
      <label>By <select class="field-input" data-cd-pay="method">${Object.entries(C.METHODS).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select></label>
      <label>Note <input class="field-input" data-cd-pay="note" placeholder="Check 1042"></label>
      <button type="button" class="btn" data-cd-add="payment">Add payment</button>
    </div>
    <h3 class="cd-h">Change orders</h3>
    <ul class="cd-list">${c.changeOrders.map(x => `<li>${e(x.on)} · ${e(x.what)} · ${e(C.money(x.amount))}${x.signed ? " · signed" : ""} ${rm("changeOrders", x.id)}</li>`).join("") || `<li class="field-hint">None.</li>`}</ul>
    <div class="cd-grid cd-add">
      <label>Date <input type="date" class="field-input" data-cd-co="on"></label>
      <label>What changed <input class="field-input" data-cd-co="what"></label>
      <label>Amount <input class="field-input" inputmode="decimal" data-cd-co="amount"></label>
      <label class="cd-check"><input type="checkbox" data-cd-co="signed"> Signed</label>
      <button type="button" class="btn" data-cd-add="change">Add change order</button>
    </div>
    <h3 class="cd-h">Defects</h3>
    <ul class="cd-list">${c.defects.map(d => `<li>${d.where ? `${e(d.where)}: ` : ""}${e(d.what)} · ${d.estimate != null ? e(C.money(d.estimate)) : "<em>no estimate</em>"}${d.exhibitIds.length ? ` · photos ${e(d.exhibitIds.join(", "))}` : ""} ${rm("defects", d.id)}</li>`).join("") || `<li class="field-hint">None.</li>`}</ul>
    <div class="cd-grid cd-add">
      <label>Where <input class="field-input" data-cd-def="where" placeholder="Kitchen ceiling"></label>
      <label>Defect <input class="field-input" data-cd-def="what"></label>
      <label>Repair estimate <input class="field-input" inputmode="decimal" data-cd-def="estimate"></label>
      <label>Photo <select class="field-input" data-cd-def="exhibit"><option value="">None</option>${exhibits.map(x => `<option value="${e(x.id)}">${e(x.label)}</option>`).join("")}</select></label>
      <button type="button" class="btn" data-cd-add="defect">Add defect</button>
    </div>
    <h3 class="cd-h">Subcontractors and suppliers</h3>
    <ul class="cd-list">${c.liens.map(l => `<li>${e(l.name)} (${e(l.role)}) · ${l.waiverOn ? `lien waiver ${e(l.waiverOn)}` : "<strong>no lien waiver</strong>"} ${rm("liens", l.id)}</li>`).join("") || `<li class="field-hint">None listed.</li>`}</ul>
    <div class="cd-grid cd-add">
      <label>Name <input class="field-input" data-cd-lien="name"></label>
      <label>Role <select class="field-input" data-cd-lien="role"><option value="supplier">Supplier</option><option value="subcontractor">Subcontractor</option></select></label>
      <label>Waiver received <input type="date" class="field-input" data-cd-lien="waiverOn"></label>
      <button type="button" class="btn" data-cd-add="lien">Add</button>
    </div>
    <div class="cd-actions">
      <button type="button" class="btn btn-primary" data-cd-draft>Draft the demand letter</button>
      <button type="button" class="btn" data-cd-damages>Send the claim to Damages</button>
    </div>
    <div class="cd-warn">${C.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>
    <p class="field-hint">Information, not legal advice.</p>`;
};

window.openContractorDispute = async function openContractorDispute() {
  const wrap = document.createElement("div");
  wrap.className = "contractor-dispute";
  const draw = () => renderContractorDispute(wrap);
  draw();
  const done = r => { if (r && r.error) return notify(r.error, "error"); saveCaseState(); draw(); };
  const val = sel => { const el = wrap.querySelector(sel); return el ? (el.type === "checkbox" ? el.checked : el.value) : ""; };
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.cd) done(ContractorDispute.set(caseData, { [t.dataset.cd]: t.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    const C = ContractorDispute;
    if (b.dataset.cdAdd === "payment") done(C.addPayment(caseData, { on: val('[data-cd-pay="on"]'), amount: val('[data-cd-pay="amount"]'), method: val('[data-cd-pay="method"]'), note: val('[data-cd-pay="note"]') }));
    else if (b.dataset.cdAdd === "change") done(C.addChangeOrder(caseData, { on: val('[data-cd-co="on"]'), what: val('[data-cd-co="what"]'), amount: val('[data-cd-co="amount"]'), signed: val('[data-cd-co="signed"]') }));
    else if (b.dataset.cdAdd === "defect") { const x = val('[data-cd-def="exhibit"]'); done(C.addDefect(caseData, { where: val('[data-cd-def="where"]'), what: val('[data-cd-def="what"]'), estimate: val('[data-cd-def="estimate"]'), exhibitIds: x ? [x] : [] })); }
    else if (b.dataset.cdAdd === "lien") done(C.addLienParty(caseData, { name: val('[data-cd-lien="name"]'), role: val('[data-cd-lien="role"]'), waiverOn: val('[data-cd-lien="waiverOn"]') }));
    else if (b.dataset.cdDel) { const [list, id] = b.dataset.cdDel.split(":"); C.remove(caseData, list, id); done(); }
    else if (b.hasAttribute("data-cd-damages")) {
      const amt = syncContractorDamages(); saveCaseState();
      notify(amt ? `Damages now shows ${C.money(amt)} to finish and repair.` : "Nothing to claim yet by these numbers.", amt ? "success" : "info");
    } else if (b.hasAttribute("data-cd-draft")) {
      const r = draftContractorDemand();
      if (r.error) return notify(r.error, "error");
      notify(`Drafted "${r.title}".`, "success");
    }
  });
  await openDialog({ title: "Contractor dispute", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
