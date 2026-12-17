// Function Module: Magistrate judge's recommendation (#709). Case → Magistrate judge's recommendation: when it was
// served, each finding and the objection to it, the 14-day deadline, consent, and the drafted objections.
window.moEsc = function moEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.moOpts = function moOpts() {
  const ctx = getDocumentContext();
  return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff" };
};

window.draftMagistrateObjections = function draftMagistrateObjections() {
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), t = "OBJECTIONS TO THE MAGISTRATE JUDGE'S REPORT AND RECOMMENDATION";
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  createDraft("objection", "Objections to the report and recommendation", wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${MagistrateObjections.objectionsHtml(caseData, moOpts())}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`));
  saveCaseState();
  return { title: "Objections to the report and recommendation" };
};

window.renderMagistrateObjections = function renderMagistrateObjections(wrap) {
  const M = MagistrateObjections, v = M.state(caseData), o = moOpts(), due = M.objectionsDue(caseData);
  const date = (k, label) => `<label>${moEsc(label)} <input type="date" class="field-input" data-mo="${k}" value="${moEsc(v[k] || "")}"></label>`;
  const pick = (k, label, opts) => `<label>${moEsc(label)} <select class="field-input" data-mo="${k}">${Object.entries(opts).map(([key, d]) => `<option value="${key}"${v[k] === key ? " selected" : ""}>${moEsc(d)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <p class="field-hint">A magistrate judge's report and recommendation becomes the ruling unless you object, specifically and on time.</p>
    ${due && !v.objectionsFiledOn ? `<p class="mo-due">Objections due ${moEsc(due)}</p>` : ""}
    <div class="mo-fields">
      <label class="mo-wide">What it decides <input class="field-input" data-mo="title" value="${moEsc(v.title)}" placeholder="e.g. Defendant's motion to dismiss"></label>
      ${date("servedOn", "Served on")}${pick("method", "Served how", M.METHODS)}${pick("recommends", "It recommends", M.RECOMMENDS)}${pick("consent", "Consent to the magistrate judge", M.CONSENT)}
    </div>
    <h4>Findings and your objections</h4>
    <ol class="mo-findings">${v.findings.map((f, i) => `<li><div class="mo-finding"><strong>${moEsc(f.text)}</strong>
      <label class="mo-check"><input type="checkbox" data-mo-f="object" data-i="${i}"${f.object ? " checked" : ""}> Object to this</label></div>
      ${f.object ? `<textarea class="field-input" data-mo-f="why" data-i="${i}" placeholder="Why it's wrong" aria-label="Why finding ${i + 1} is wrong">${moEsc(f.why)}</textarea>
      <input class="field-input" data-mo-f="cites" data-i="${i}" value="${moEsc(f.cites)}" placeholder="Record or case citations" aria-label="Citations for finding ${i + 1}">` : ""}</li>`).join("")}</ol>
    <div class="mo-add"><input class="field-input" data-mo-new placeholder="A finding or conclusion in the report" aria-label="New finding"><button type="button" class="btn" data-mo-add>Add</button></div>
    <div class="mo-fields">${date("objectionsFiledOn", "Our objections filed on")}${date("theirObjectionsServedOn", "Their objections served on")}${v.theirObjectionsServedOn ? date("responseFiledOn", "Our response filed on") : ""}</div>
    ${M.warnings(caseData, o).map(w => `<p class="field-hint mo-warn">${moEsc(w)}</p>`).join("")}
    <div class="mo-actions"><button type="button" class="btn btn-primary" data-mo-draft>Draft the objections</button></div>`;
};

window.openMagistrateObjections = async function openMagistrateObjections() {
  const wrap = document.createElement("div");
  wrap.className = "magistrate-objections";
  const draw = () => renderMagistrateObjections(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target;
    if (t.dataset.mo) MagistrateObjections.set(caseData, { [t.dataset.mo]: t.value });
    else if (t.dataset.moF) MagistrateObjections.updateFinding(caseData, t.dataset.i, { [t.dataset.moF]: t.type === "checkbox" ? t.checked : t.value });
    else return;
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-mo-add")) {
      const out = MagistrateObjections.addFinding(caseData, { text: wrap.querySelector("[data-mo-new]").value });
      if (out.error) { notify(out.error, "error"); return; }
      saveCaseState();
      draw();
    } else if (btn.hasAttribute("data-mo-draft")) {
      draftMagistrateObjections();
      notify("Drafted objections to the report and recommendation.", "success");
    }
  });
  await openDialog({ title: "Magistrate judge's recommendation", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
