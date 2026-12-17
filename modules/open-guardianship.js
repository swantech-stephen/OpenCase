// Function Module: Guardianship (#882). The person, why, options tried, relatives to notify, steps, property and the
// dates after appointment, and drafts. Logic in guardianship.js.
window.gdnEsc = function gdnEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the petition worksheet ("petition"), the notice list ("notice"), the inventory ("inventory") or the annual
 * report outline ("report") */
window.draftGuardianshipDoc = function draftGuardianshipDoc(which = "petition") {
  const G = Guardianship;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "petition" ? ["complaint", "Worksheet: petition for guardianship", G.petitionHtml(caseData, { name })]
    : which === "notice" ? ["notice", "Guardianship notice list", G.noticeHtml(caseData)]
    : which === "inventory" ? ["notice", "Guardianship inventory", G.inventoryHtml(caseData, { name })]
    : which === "report" ? ["notice", "Outline: guardian's annual report", G.reportHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is petition, notice, inventory or report." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderGuardianship = function renderGuardianship(wrap) {
  const G = Guardianship, e = gdnEsc, t = G.read(caseData), d = G.dates(caseData), sum = G.totals(caseData), today = new Date().toISOString().slice(0, 10);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "number" ? ' type="number" min="1" max="365"' : ""} class="field-input" data-gdn="${k}" value="${e(t[k] || "")}"></label>`;
  const sel = (k, label, map) => `<label>${label} <select class="field-input" data-gdn="${k}"><option value="">—</option>${Object.entries(map).map(([o, l]) => `<option value="${o}"${t[k] === o ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const due = d.hearingOn && d.hearingOn >= today ? `Hearing ${d.hearingOn}` : d.inventoryDue && !t.inventoryOn ? `Inventory due ${d.inventoryDue}` : d.reportDue ? `Yearly report due ${d.reportDue}` : "";
  const dl = [d.hearingOn && ["Hearing", d.hearingOn], d.inventoryDue && ["Inventory due", d.inventoryDue], d.reportDue && ["Yearly report due", d.reportDue]].filter(Boolean);
  wrap.innerHTML = `
    ${due ? `<p class="gdn-due">${e(due)}</p>` : ""}
    <div class="gdn-grid">${sel("role", "Your role", G.ROLE)}${inp("person", "The person")}${sel("age", "Age", G.AGE)}${inp("relationship", "Your relationship")}${sel("scope", "Guardianship asked for", G.SCOPE)}
      ${inp("petitionedOn", "Petition filed", "date")}${inp("hearingOn", "Hearing", "date")}${inp("appointedOn", "Guardian appointed", "date")}${inp("inventoryOn", "Inventory filed", "date")}${inp("lastReportOn", "Last yearly report", "date")}
      ${inp("inventoryDays", `Days for the inventory (default ${G.inventoryDays({ caseInfo: caseData.caseInfo })})`, "number")}</div>
    <label class="gdn-wide">Why it's needed <textarea class="field-input" data-gdn="why" rows="2">${e(t.why)}</textarea></label>
    <h4>Less restrictive options tried or considered</h4>
    <div class="gdn-checks">${Object.entries(G.TRIED).map(([k, l]) => `<label class="gdn-check"><input type="checkbox" data-gdn-tried="${k}"${t.tried[k] ? " checked" : ""}> ${e(l)}</label>`).join("")}</div>
    <ul class="gdn-dates">${dl.map(([l, v]) => `<li><span>${e(l)}</span><strong>${e(v)}</strong></li>`).join("")}</ul>
    <h4>Steps</h4>
    <ul class="gdn-steps">${G.steps(caseData).map(s => `<li><label class="gdn-check"><input type="checkbox" data-gdn-step="${s.id}"${s.done ? " checked" : ""}> ${e(s.text)}</label></li>`).join("")}</ul>
    <h4>Relatives and others to notify</h4>
    <ul class="gdn-list">${t.relatives.map(r => `<li><span><strong>${e(r.name)}</strong>${r.relation ? ` · ${e(r.relation)}` : ""}${r.address ? ` · ${e(r.address)}` : ""}</span>
      <div class="gdn-row-actions"><label class="gdn-mini">Notice sent<input type="date" class="field-input" data-gdn-noticed="${e(r.id)}" value="${e(r.noticedOn)}" aria-label="Notice sent to ${e(r.name)}"></label>
      <button type="button" class="btn btn-sm" data-gdn-remove="relatives:${e(r.id)}" aria-label="Remove ${e(r.name)}">Remove</button></div></li>`).join("") || '<li class="field-hint">None yet. Usually the spouse, adult children, parents and siblings.</li>'}</ul>
    <div class="gdn-add" data-group="relative"><input class="field-input" data-new="name" placeholder="Name" aria-label="Relative's name"><input class="field-input" data-new="relation" placeholder="Relation" aria-label="Relation"><input class="field-input" data-new="address" placeholder="Address" aria-label="Address"><button type="button" class="btn" data-gdn-add="relative">Add relative</button></div>
    ${t.scope === "person" ? "" : `<h4>Property and income</h4>
    <ul class="gdn-list">${t.assets.map(x => `<li><span>${e(x.what)}${x.value ? ` · <strong>${e(G.money(x.value))}</strong>` : ""}${x.income ? ` · ${e(G.money(x.income))}/month` : ""}</span><button type="button" class="btn btn-sm" data-gdn-remove="assets:${e(x.id)}" aria-label="Remove ${e(x.what)}">Remove</button></li>`).join("") || '<li class="field-hint">None yet. Bank accounts, home, vehicles, retirement, Social Security or a pension.</li>'}</ul>
    ${t.assets.length ? `<p class="gdn-total">Property ${e(G.money(sum.value))} · income ${e(G.money(sum.income))} a month</p>` : ""}
    <div class="gdn-add" data-group="asset"><input class="field-input" data-new="what" placeholder="Property or income" aria-label="Property or income"><input class="field-input" data-new="value" placeholder="Value ($)" aria-label="Value in dollars"><input class="field-input" data-new="income" placeholder="Monthly income ($)" aria-label="Monthly income in dollars"><button type="button" class="btn" data-gdn-add="asset">Add</button></div>`}
    <div class="gdn-actions">
      <button type="button" class="btn btn-primary" data-gdn-doc="petition">Draft: petition worksheet</button>
      <button type="button" class="btn" data-gdn-doc="notice">Draft: notice list</button>
      ${t.scope === "person" ? "" : '<button type="button" class="btn" data-gdn-doc="inventory">Draft: inventory</button>'}
      <button type="button" class="btn" data-gdn-doc="report">Draft: annual report outline</button></div>
    <div class="gdn-links">
      <button type="button" class="btn-link" data-gdn-open="elder">Elder financial exploitation</button>
      <button type="button" class="btn-link" data-gdn-open="waiver">Fee waiver</button></div>
    <div class="gdn-warn">${G.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openGuardianship = async function openGuardianship() {
  const G = Guardianship, wrap = document.createElement("div");
  wrap.className = "guardianship";
  const draw = () => renderGuardianship(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.gdn) done(G.set(caseData, { [x.dataset.gdn]: x.value }));
    else if (x.dataset.gdnTried) done(G.toggle(caseData, "tried", x.dataset.gdnTried, x.checked));
    else if (x.dataset.gdnStep) done(G.toggle(caseData, "done", x.dataset.gdnStep, x.checked));
    else if (x.dataset.gdnNoticed) done(G.noticed(caseData, x.dataset.gdnNoticed, x.value));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.gdnDoc) { const r = draftGuardianshipDoc(b.dataset.gdnDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.gdnAdd) {
      const f = {}; b.closest(".gdn-add").querySelectorAll("[data-new]").forEach(i => { f[i.dataset.new] = i.value; });
      done(b.dataset.gdnAdd === "relative" ? G.addRelative(caseData, f) : G.addAsset(caseData, f));
    }
    else if (b.dataset.gdnRemove) { const [g, rid] = b.dataset.gdnRemove.split(":"); done(G.remove(caseData, g, rid)); }
    else if (b.dataset.gdnOpen) {
      wrap.closest("dialog")?.close();
      ({ elder: () => openElderExploitation?.(), waiver: () => openFeeWaiver?.() })[b.dataset.gdnOpen]();
    }
  });
  await openDialog({ title: "Guardianship", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
