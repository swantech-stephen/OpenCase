// Function Module: Workplace safety complaint (OSHA) and retaliation (#1040). The employer, hazards, reports,
// retaliation, documents (exhibits) and drafts. Logic in workplace-safety.js.
window.oshEsc = function oshEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts an OSHA safety complaint ("complaint"), an 11(c) retaliation worksheet ("retaliation") or a hazard letter ("employer") */
window.draftWorkplaceSafetyDoc = function draftWorkplaceSafetyDoc(which = "complaint") {
  const W = WorkplaceSafety, name = getDocumentContext?.().activeParty?.name || "";
  const map = { complaint: ["OSHA safety complaint", W.complaintHtml], retaliation: ["OSHA retaliation complaint worksheet", W.retaliationHtml], employer: ["Safety hazard letter to employer", W.employerHtml] };
  if (!map[which]) return { error: "Document is complaint, retaliation or employer." };
  const [title, fn] = map[which];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name })}</div>`);
  saveCaseState();
  return { title };
};

/** Files photos, injury records, reports, OSHA papers and discipline notices as exhibits tagged workplace-safety */
window.addWorkplaceSafetyDocs = async function addWorkplaceSafetyDocs(files) {
  const W = WorkplaceSafety;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, W.TAG); ex.workplaceSafety = { at: new Date().toISOString() }; }
  W.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderWorkplaceSafety = function renderWorkplaceSafety(wrap) {
  const W = WorkplaceSafety, e = oshEsc, w = W.read(caseData), A = W.analysis(caseData);
  const f = (k, l, type = "text") => `<label class="osh-mini">${l}<input${type === "date" ? ' type="date"' : ""} class="field-input" data-osh-field="${k}" value="${e(w[k])}"></label>`;
  const c = (k, l) => `<label class="osh-check"><input type="checkbox" data-osh-field="${k}"${w[k] ? " checked" : ""}> ${l}</label>`;
  const flag = (on, x) => (on ? ` <em class="osh-near">${x}</em>` : "");
  wrap.innerHTML = `
    <div class="osh-fields">${f("employer", "Employer")}${f("worksite", "Worksite")}${c("statePlan", "My state runs its own plan")}${c("imminent", "Someone could be killed or badly hurt now")}</div>
    <h4>Hazards${flag(A.unfixed, "not fixed")}</h4>
    <ul class="osh-list">${w.hazards.map(x => `<li><div class="osh-row"><span><strong>${e(x.id)}</strong> ${e(x.what)}${x.where ? `, ${e(x.where)}` : ""}${x.since ? ` (since ${e(x.since)})` : ""}${x.injuries ? `; injuries: ${e(x.injuries)}` : ""}</span>
      <label class="osh-check"><input type="checkbox" data-osh-fix="${e(x.id)}"${x.fixed ? " checked" : ""}> Fixed</label>
      <button type="button" class="btn btn-sm" data-osh-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></div></li>`).join("") || `<li class="osh-empty">None yet.</li>`}</ul>
    <div class="osh-add"><input class="field-input" id="oshWhat" placeholder="The hazard" aria-label="The hazard"><input class="field-input" id="oshWhere" placeholder="Where" aria-label="Where">
      <label class="osh-mini">Since<input type="date" class="field-input" id="oshSince"></label><input class="field-input" id="oshInj" placeholder="Injuries, if any" aria-label="Injuries">
      <button type="button" class="btn btn-sm" data-osh-act="hazard">Add</button></div>
    <h4>Reports</h4>
    <div class="osh-fields">${f("toldEmployerOn", "Told employer on", "date")}${f("oshaFiledOn", "Filed with OSHA on", "date")}${f("oshaCase", "OSHA case number")}${f("inspectionOn", "Inspection on", "date")}${c("confidential", "Asked OSHA to keep my name confidential")}</div>
    <h4>Retaliation${flag(A.retaliationNear, `file by ${e(A.retaliationBy)}`)}${flag(A.retaliationPassed, "30 days passed")}${flag(A.soonAfter, "soon after report")}</h4>
    <div class="osh-fields">${f("adverse", "What happened (fired, hours cut...)")}${f("adverseOn", "On", "date")}${f("retaliationFiledOn", "Retaliation complaint filed on", "date")}</div>
    <div class="osh-docs"><span>${w.docs.length ? `<strong>Documents: ${w.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add dated photos or video of the hazards, injury records, your reports, OSHA papers and any discipline notices."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="osh-files" aria-label="Workplace safety documents"></label></div>
    <div class="osh-actions"><button type="button" class="btn btn-primary" data-osh-doc="complaint">Draft: OSHA complaint</button><button type="button" class="btn" data-osh-doc="retaliation">Draft: retaliation worksheet</button><button type="button" class="btn" data-osh-doc="employer">Draft: letter to employer</button></div>
    <div class="osh-links"><button type="button" class="btn-link" data-osh-open="whistle">Whistleblower retaliation</button><button type="button" class="btn-link" data-osh-open="deadlines">Deadlines</button></div>
    <div class="osh-warn">${W.warnings(caseData).map(x => `<p>${e(x)}</p>`).join("")}</div>`;
};

window.openWorkplaceSafety = async function openWorkplaceSafety() {
  const W = WorkplaceSafety, wrap = document.createElement("div");
  wrap.className = "workplace-safety";
  const draw = () => renderWorkplaceSafety(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`)?.value || "";
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".osh-files")) { const n = await addWorkplaceSafetyDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.oshFix) done(W.updateHazard(caseData, x.dataset.oshFix, { fixed: x.checked }));
    else if (x.dataset.oshField) done(W.set(caseData, { [x.dataset.oshField]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.oshAct) {
      const r = W.addHazard(caseData, { what: v("oshWhat"), where: v("oshWhere"), since: v("oshSince"), injuries: v("oshInj") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    }
    else if (b.dataset.oshDel) done(W.removeHazard(caseData, b.dataset.oshDel));
    else if (b.dataset.oshDoc) { const r = draftWorkplaceSafetyDoc(b.dataset.oshDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.oshOpen) { wrap.closest("dialog")?.close(); ({ whistle: () => openWhistleblower?.(), deadlines: () => openDeadlines?.() })[b.dataset.oshOpen]?.(); }
  });
  await openDialog({ title: "Workplace safety (OSHA)", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
