// Function Module: Divorce on your own (#881). Dates, residency, the papers, property and debts, and drafts. Logic in
// divorce.js.
window.dvcEsc = function dvcEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the financial disclosure worksheet ("disclosure"), the settlement agreement outline ("agreement") or the
 * proposed property division ("division") */
window.draftDivorceDoc = function draftDivorceDoc(which = "disclosure") {
  const D = Divorce;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "disclosure" ? ["notice", "Financial disclosure worksheet", D.disclosureHtml(caseData, { name })]
    : which === "agreement" ? ["stipulation", "Outline: marital settlement agreement", D.agreementHtml(caseData, { name })]
    : which === "division" ? ["notice", "Proposed division of property and debts", D.divisionHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is disclosure, agreement or division." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderDivorce = function renderDivorce(wrap) {
  const D = Divorce, e = dvcEsc, t = D.read(caseData), d = D.dates(caseData), sum = D.totals(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-dvc="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, label, map, v) => `<label>${label} <select class="field-input" data-dvc="${k}"><option value="">—</option>${Object.entries(map).map(([o, l]) => `<option value="${o}"${v === o ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const isel = (x, k, label, map) => `<label class="dvc-mini">${label}<select class="field-input" data-dvc-item="${e(x.id)}" data-field="${k}" aria-label="${e(label)} for ${e(x.what)}"><option value="">—</option>${Object.entries(map).map(([o, l]) => `<option value="${o}"${x[k] === o ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const due = t.role === "responding" && d.responseDue && !t.done.response ? `Response due ${d.responseDue}` : d.disclosureDue && !t.disclosedOn ? `Financial disclosures due ${d.disclosureDue}` : "";
  const dl = [d.responseDue && ["Response due", d.responseDue], d.disclosureDue && ["Disclosures due", d.disclosureDue], d.waitingEnds && ["Waiting period ends", d.waitingEnds], d.residencyMet && ["Residency time met", d.residencyMet]].filter(Boolean);
  wrap.innerHTML = `
    ${due ? `<p class="dvc-due">${e(due)}</p>` : ""}
    <div class="dvc-grid">${sel("role", "Who filed", D.ROLE, t.role)}${inp("spouse", "Spouse's name")}${inp("marriedOn", "Married", "date")}${inp("separatedOn", "Separated", "date")}
      ${inp("myResidenceSince", "Living in this state since", "date")}${inp("county", "County")}${sel("agreed", "Agreed?", D.AGREED, t.agreed)}
      ${inp("filedOn", "Petition filed", "date")}${inp("servedOn", "Served", "date")}${inp("disclosedOn", "Disclosures exchanged", "date")}</div>
    <div class="dvc-checks"><label class="dvc-check"><input type="checkbox" data-dvc="children"${t.children ? " checked" : ""}> Minor children of the marriage</label></div>
    <ul class="dvc-dates">${dl.map(([l, v]) => `<li><span>${e(l)}</span><strong>${e(v)}</strong></li>`).join("")}</ul>
    <h4>The papers</h4>
    <ul class="dvc-steps">${D.steps(caseData).map(s => `<li><label class="dvc-check"><input type="checkbox" data-dvc-step="${s.id}"${s.done ? " checked" : ""}> ${e(s.text)}</label></li>`).join("")}</ul>
    <h4>Property and debts</h4>
    <ul class="dvc-list">${t.items.map(x => `<li><span><strong>${e(x.what)}</strong> · ${e(D.KIND[x.kind])} · ${e(D.money(D.net(x)))} net${x.why ? ` · ${e(x.why)}` : ""}</span>
      <div class="dvc-item-row">${isel(x, "holder", "In whose name", D.HOLDER)}${isel(x, "type", "Marital or separate", D.TYPE)}${x.type === "separate" ? "" : isel(x, "to", "Goes to", D.TO)}</div>
      <button type="button" class="btn btn-sm" data-dvc-remove="${e(x.id)}" aria-label="Remove ${e(x.what)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet. Add the home, vehicles, bank and retirement accounts, valuables, loans and credit cards.</li>'}</ul>
    ${t.items.length ? `<p class="dvc-total">Marital estate ${e(D.money(sum.marital))}${sum.unsure ? ` (+ ${e(D.money(sum.unsure))} not sure)` : ""} · to me ${e(D.money(sum.me))} · to spouse ${e(D.money(sum.spouse))}${sum.unassigned ? ` · not assigned ${e(D.money(sum.unassigned))}` : ""}</p>` : ""}
    <div class="dvc-add">
      <select class="field-input" data-new="kind" aria-label="Asset or debt"><option value="asset">Asset</option><option value="debt">Debt</option></select>
      <input class="field-input" data-new="what" placeholder="Item (for example, the house)" aria-label="Item">
      <input class="field-input" data-new="value" placeholder="Value or balance ($)" aria-label="Value or balance in dollars">
      <input class="field-input" data-new="owed" placeholder="Owed on it ($)" aria-label="Owed on it in dollars">
      <select class="field-input" data-new="type" aria-label="Marital or separate"><option value="unsure">Marital or separate?</option><option value="marital">Marital</option><option value="separate">Separate</option></select>
      <input class="field-input" data-new="why" placeholder="Why (gift, before marriage…)" aria-label="Why">
      <button type="button" class="btn" data-dvc-add>Add item</button></div>
    <div class="dvc-actions">
      <button type="button" class="btn btn-primary" data-dvc-doc="disclosure">Draft: financial disclosure worksheet</button>
      <button type="button" class="btn" data-dvc-doc="division">Draft: proposed property division</button>
      <button type="button" class="btn" data-dvc-doc="agreement">Draft: settlement agreement outline</button></div>
    <div class="dvc-links">
      <button type="button" class="btn-link" data-dvc-open="parenting">Parenting plan</button>
      <button type="button" class="btn-link" data-dvc-open="support">Child support change</button>
      <button type="button" class="btn-link" data-dvc-open="protection">Protection from abuse or stalking</button>
      <button type="button" class="btn-link" data-dvc-open="name">Name change</button></div>
    <div class="dvc-warn">${D.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openDivorce = async function openDivorce() {
  const D = Divorce, wrap = document.createElement("div");
  wrap.className = "divorce";
  const draw = () => renderDivorce(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.dvc) done(D.set(caseData, { [x.dataset.dvc]: x.type === "checkbox" ? x.checked : x.value }));
    else if (x.dataset.dvcStep) done(D.check(caseData, x.dataset.dvcStep, x.checked));
    else if (x.dataset.dvcItem) done(D.updateItem(caseData, x.dataset.dvcItem, { [x.dataset.field]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.dvcDoc) { const r = draftDivorceDoc(b.dataset.dvcDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if ("dvcAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".dvc-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(D.addItem(caseData, f)); }
    else if (b.dataset.dvcRemove) done(D.removeItem(caseData, b.dataset.dvcRemove));
    else if (b.dataset.dvcOpen) {
      wrap.closest("dialog")?.close();
      ({ parenting: () => openParentingPlan?.(), support: () => openChildSupport?.(), protection: () => openCivilProtection?.(), name: () => openNameChange?.() })[b.dataset.dvcOpen]();
    }
  });
  await openDialog({ title: "Divorce on your own", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
