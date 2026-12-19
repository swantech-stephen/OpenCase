// Function Module: Crop or livestock insurance losses (#1089). The policy, each loss, notice, appraisals, production
// records from Fields and animals, the decision, and the notice, worksheet request and disagreement letters.
// Logic in crop-insurance.js.
window.ciEsc = function ciEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the notice of loss ("notice"), the worksheet request ("worksheets") or the written disagreement ("disagree") */
window.draftCropInsuranceDoc = function draftCropInsuranceDoc(id, which = "notice") {
  const C = CropInsurance, x = C.read(caseData).losses.find(l => l.id === id); if (!x) return { error: `No loss ${id}.` };
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "notice" ? [`Notice of loss: ${x.crop}`, C.noticeHtml(caseData, id, { name })] : which === "worksheets" ? [`Request for adjuster's worksheets: ${x.crop}`, C.worksheetRequestHtml(caseData, id, { name })]
    : which === "disagree" ? [`Disagreement with claim decision: ${x.crop}`, C.disagreementHtml(caseData, id, { name })] : [];
  if (!title) return { error: "Document is notice, worksheets or disagree." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files photos, weather reports and scale tickets as exhibits tagged crop-insurance */
window.addCropInsuranceDocs = async function addCropInsuranceDocs(files) {
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) CaseDocs.addTag(caseData, ex, CropInsurance.TAG);
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderCropInsurance = function renderCropInsurance(wrap, pick) {
  const C = CropInsurance, e = ciEsc, t = C.read(caseData), A = C.analysis(caseData), x = t.losses.find(l => l.id === pick);
  const opts = (map, v) => Object.entries(map).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${e(l)}</option>`).join("");
  const docs = CaseDocs.exhibits(caseData).filter(ex => (ex.tags || []).includes(C.TAG));
  let editor = "";
  if (x) {
    const f = (k, l, type = "text") => `<label>${l} <input ${type === "date" ? 'type="date"' : type === "num" ? 'inputmode="numeric"' : type === "money" ? 'inputmode="decimal"' : ""} class="field-input" data-cil="${k}" value="${e(type === "money" ? (x[k] ? (x[k] / 100).toFixed(2) : "") : x[k] || "")}"></label>`;
    const fields = window.FarmLogs && caseData.farm ? FarmLogs.state(caseData).fields : [];
    const prod = C.production(caseData, x.id);
    editor = `<div class="ci-editor">
      <div class="ci-grid">${f("crop", "Crop or herd")}${f("unit", "Unit")}<label>Cause <select class="field-input" data-cil="cause">${opts(C.CAUSES, x.cause)}</select></label>${f("lossOn", "Damage on", "date")}
        ${f("discoveredOn", "Found on", "date")}${f("noticeHours", "Notice within (hours, from policy)", "num")}${f("noticeOn", "Notice given on", "date")}<label>How <select class="field-input" data-cil="noticeHow">${opts(C.HOW, x.noticeHow)}</select></label>
        ${f("destroyedOn", "Destroyed or replanted on", "date")}</div>
      ${fields.length ? `<div class="ci-fields"><span>Fields:</span>${fields.map(fl => `<label><input type="checkbox" data-ci-field="${e(fl.id)}"${x.fieldIds.includes(fl.id) ? " checked" : ""}> ${e(fl.name)}</label>`).join("")}</div>` : ""}
      ${prod.length ? `<ul class="ci-prod">${prod.map(p => `<li>${e(p.date)} ${e(p.field)}: ${e(p.what)}${p.crop ? ` ${e(p.crop)}` : ""}${p.yieldText ? `, ${e(p.yieldText)}` : ""}</li>`).join("")}</ul>` : ""}
      <h4>Adjuster's appraisals</h4>
      <ul class="ci-list">${x.appraisals.map(a => `<li><span>${a.on ? `<strong>${e(a.on)}</strong> · ` : ""}${e(a.adjuster || "Adjuster")}${a.expected ? ` · expected ${e(a.expected)}` : ""}${a.appraised ? ` · found ${e(a.appraised)}` : ""}</span><button type="button" class="btn btn-sm" data-ci-del="${e(a.id)}" aria-label="Remove ${e(a.id)}">Remove</button></li>`).join("") || `<li class="ci-empty">None yet.</li>`}</ul>
      <div class="ci-add"><input type="date" class="field-input" id="ciApOn" aria-label="Appraisal date"><input class="field-input" id="ciApWho" placeholder="Adjuster" aria-label="Adjuster"><input class="field-input" id="ciApExp" placeholder="Expected (180 bu/ac)" aria-label="Expected yield"><input class="field-input" id="ciApFound" placeholder="Found (95 bu/ac)" aria-label="Appraised yield"><button type="button" class="btn btn-sm" data-ci-act="appraisal">Add</button></div>
      <h4>Decision</h4>
      <div class="ci-grid"><label>Decision <select class="field-input" data-cil="decision">${opts(C.DECISIONS, x.decision)}</select></label>${f("decisionOn", "Decision on", "date")}${f("paid", "Paid ($)", "money")}${f("disagreeDays", "Days to disagree (from the letter)", "num")}</div>
      <div class="ci-actions"><button type="button" class="btn btn-primary" data-ci-doc="notice">Draft: notice of loss</button><button type="button" class="btn" data-ci-doc="worksheets">Draft: ask for worksheets</button><button type="button" class="btn" data-ci-doc="disagree"${x.decision === "denied" || x.decision === "partial" ? "" : " disabled"}>Draft: disagreement</button><button type="button" class="btn btn-sm" data-ci-del="${e(x.id)}">Remove loss</button></div>
    </div>`;
  }
  wrap.innerHTML = `
    <div class="ci-grid"><label>Insurance company <input class="field-input" data-ci="insurer" value="${e(t.insurer)}"></label><label>Policy number <input class="field-input" data-ci="policy" value="${e(t.policy)}"></label><label>Agent <input class="field-input" data-ci="agent" value="${e(t.agent)}"></label><label>Agent phone or email <input class="field-input" data-ci="agentContact" value="${e(t.agentContact)}"></label></div>
    <h4>Losses</h4>
    <ul class="ci-list">${t.losses.map(l => `<li class="${l.id === pick ? "ci-picked" : ""}${A.noNotice.includes(l.id) || A.lateNotice.includes(l.id) ? " ci-flagged" : ""}"><button type="button" class="btn-link" data-ci-pick="${e(l.id)}">${e(l.crop)}${l.unit ? ` · unit ${e(l.unit)}` : ""}</button><span>${e(C.CAUSES[l.cause])} · ${e(C.DECISIONS[l.decision])}${l.paid ? ` · ${e(C.money(l.paid))}` : ""}</span></li>`).join("") || `<li class="ci-empty">None yet.</li>`}</ul>
    <div class="ci-add"><input class="field-input" id="ciCrop" placeholder="Corn" aria-label="Crop or herd"><select class="field-input" id="ciCause" aria-label="Cause of loss">${opts(C.CAUSES, "hail")}</select><input type="date" class="field-input" id="ciFound" aria-label="Damage found on"><button type="button" class="btn btn-sm" data-ci-act="loss">Add loss</button></div>
    ${editor}
    <div class="ci-docs"><span>${docs.length ? `<strong>Documents: ${docs.map(d => e(d.id)).join(", ")}</strong>` : "Add dated photos, weather reports, scale tickets and letters."}</span><label class="btn btn-sm">Add documents<input type="file" multiple hidden class="ci-files" aria-label="Crop insurance documents"></label></div>
    <div class="ci-links"><button type="button" class="btn-link" data-ci-open="farm">Fields and animals</button><button type="button" class="btn-link" data-ci-open="deadlines">Deadlines</button></div>
    <div class="ci-warn">${C.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openCropInsurance = async function openCropInsurance() {
  const C = CropInsurance, wrap = document.createElement("div");
  wrap.className = "crop-insurance";
  let pick = C.read(caseData).losses[0]?.id || "";
  const draw = () => renderCropInsurance(wrap, pick);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return false; } saveCaseState(); draw(); return true; };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".ci-files")) { const n = await addCropInsuranceDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.ciField) { const l = C.read(caseData).losses.find(y => y.id === pick); done(C.updateLoss(caseData, pick, { fieldIds: x.checked ? [...l.fieldIds, x.dataset.ciField] : l.fieldIds.filter(f => f !== x.dataset.ciField) })); }
    else if (x.dataset.cil) done(C.updateLoss(caseData, pick, { [x.dataset.cil]: x.value }));
    else if (x.dataset.ci) done(C.set(caseData, { [x.dataset.ci]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const v = id => wrap.querySelector(`#${id}`).value;
    if (b.dataset.ciAct === "loss") { const r = C.addLoss(caseData, { crop: v("ciCrop"), cause: v("ciCause"), discoveredOn: v("ciFound") }); if (r.loss) pick = r.loss.id; done(r); }
    else if (b.dataset.ciAct === "appraisal") done(C.addAppraisal(caseData, pick, { on: v("ciApOn"), adjuster: v("ciApWho"), expected: v("ciApExp"), appraised: v("ciApFound") }));
    else if (b.dataset.ciPick) { pick = b.dataset.ciPick; draw(); }
    else if (b.dataset.ciDel) { if (done(C.remove(caseData, b.dataset.ciDel)) && b.dataset.ciDel === pick) { pick = C.read(caseData).losses[0]?.id || ""; draw(); } }
    else if (b.dataset.ciDoc) { const r = draftCropInsuranceDoc(pick, b.dataset.ciDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.ciOpen) { wrap.closest("dialog")?.close(); ({ farm: () => openFarmLogs?.(), deadlines: () => openDeadlines?.() })[b.dataset.ciOpen]?.(); }
  });
  await openDialog({ title: "Crop and livestock insurance", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
