// Function Module: Class action settlements (#901). Each settlement with its deadlines, the choice and what it means,
// and drafts of an opt-out and an objection. Logic in class-settlements.js.
window.clsEsc = function clsEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts an opt-out ("optout") or an objection ("objection") for one settlement */
window.draftClassSettlementDoc = function draftClassSettlementDoc(sid, which = "optout", opts = {}) {
  const C = ClassSettlements, x = C.list(caseData).find(s => s.id === sid);
  if (!x) return { error: `No settlement ${sid}.` };
  const party = getDocumentContext?.().activeParty || {}, name = party.name || "", address = party.address || "";
  const [title, html] = which === "optout" ? [`Request for exclusion: ${x.name}`, C.optOutHtml(x, { name, address })]
    : which === "objection" ? [`Objection to settlement: ${x.name}`, C.objectionHtml(x, { name, address, reasons: opts.reasons || "", speak: !!opts.speak })] : [];
  if (!title) return { error: "Document is optout or objection." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderClassSettlements = function renderClassSettlements(wrap) {
  const C = ClassSettlements, e = clsEsc, items = C.list(caseData);
  const f = (x, k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-cls-edit="${e(x.id)}" data-field="${k}" value="${e(x[k])}"></label>`;
  wrap.innerHTML = `
    <p class="field-hint cls-first">Add each settlement notice you got. Pick what you'll do; the deadlines for that choice go in Deadlines.</p>
    ${items.map(x => { const s = C.status(x); return `<section class="cls-card" aria-label="${e(x.name)}">
      <h5>${e(x.name)}</h5><p class="cls-status">${e(s.text)}</p>
      <div class="cls-grid">${f(x, "court", "Court")}${f(x, "caseNumber", "Case number")}${f(x, "website", "Settlement website")}${f(x, "claimId", "Claim or notice ID")}
        ${f(x, "claimBy", "Claim deadline", "date")}${f(x, "optOutBy", "Opt-out deadline", "date")}${f(x, "objectBy", "Objection deadline", "date")}${f(x, "hearingOn", "Final approval hearing", "date")}
        <label class="cls-span">What it covers, and why you're in the class <input class="field-input" data-cls-edit="${e(x.id)}" data-field="covers" value="${e(x.covers)}"></label>
        <label>Your choice <select class="field-input" data-cls-edit="${e(x.id)}" data-field="choice"><option value="">Not decided</option>${Object.entries(C.CHOICE).map(([k, v]) => `<option value="${k}"${x.choice === k ? " selected" : ""}>${e(v.label)}</option>`).join("")}</select></label>
        ${x.choice && x.choice !== "none" ? f(x, "doneOn", "Done on", "date") : ""}
        ${x.choice === "claim" ? `<label class="cls-span">Proof the claim needs <input class="field-input" data-cls-edit="${e(x.id)}" data-field="proof" value="${e(x.proof)}"></label>` : ""}</div>
      ${x.choice ? `<p class="cls-means">${e(C.CHOICE[x.choice].means)}</p>` : `<ul class="cls-means">${Object.values(C.CHOICE).map(v => `<li><strong>${e(v.label)}:</strong> ${e(v.means)}</li>`).join("")}</ul>`}
      <div class="cls-actions">
        <button type="button" class="btn${x.choice === "optout" ? " btn-primary" : ""}" data-cls-doc="${e(x.id)}:optout">Draft: opt-out</button>
        <button type="button" class="btn${x.choice === "object" ? " btn-primary" : ""}" data-cls-doc="${e(x.id)}:objection">Draft: objection</button>
        <button type="button" class="btn btn-sm" data-cls-remove="${e(x.id)}" aria-label="Remove ${e(x.name)}">Remove</button></div>
      <div class="cls-warn">${C.warnings(x).map(w => `<p>${e(w)}</p>`).join("")}</div></section>`; }).join("")}
    <h4>Add a settlement</h4>
    <div class="cls-add">
      <input class="field-input cls-span" data-new="name" placeholder="Case name or what it's about (for example, Acme data breach)" aria-label="Settlement name">
      <label>Claim deadline <input type="date" class="field-input" data-new="claimBy"></label>
      <label>Opt-out deadline <input type="date" class="field-input" data-new="optOutBy"></label>
      <button type="button" class="btn" data-cls-add>Add settlement</button></div>`;
};

window.openClassSettlements = async function openClassSettlements() {
  const C = ClassSettlements, wrap = document.createElement("div");
  wrap.className = "class-settlements";
  const draw = () => renderClassSettlements(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => { const x = ev.target; if (x.dataset.clsEdit) done(C.edit(caseData, x.dataset.clsEdit, { [x.dataset.field]: x.value })); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("clsAdd" in b.dataset) { const f = {}; wrap.querySelectorAll(".cls-add [data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(C.add(caseData, f)); }
    else if (b.dataset.clsRemove) done(C.remove(caseData, b.dataset.clsRemove));
    else if (b.dataset.clsDoc) { const [sid, which] = b.dataset.clsDoc.split(":"); const r = draftClassSettlementDoc(sid, which); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
  });
  await openDialog({ title: "Class action settlements", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
