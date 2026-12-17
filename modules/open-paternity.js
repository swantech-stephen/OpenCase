// Function Module: Paternity (#889). The child, the parents, an acknowledgment, the steps, the test, and drafts. Logic
// in paternity.js.
window.ptnEsc = function ptnEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the petition worksheet ("petition"), the request for genetic testing ("test") or the letter to the child
 * support agency ("agency") */
window.draftPaternityDoc = function draftPaternityDoc(which = "petition") {
  const P = Paternity;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "petition" ? ["complaint", "Worksheet: petition to establish parentage", P.petitionHtml(caseData, { name })]
    : which === "test" ? ["motion", "Request for genetic testing", P.testRequestHtml(caseData, { name })]
    : which === "agency" ? ["letter", "Request to the child support agency", P.agencyHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is petition, test or agency." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderPaternity = function renderPaternity(wrap) {
  const P = Paternity, e = ptnEsc, t = P.read(caseData), d = P.dates(caseData), today = new Date().toISOString().slice(0, 10);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-ptn="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, label, map) => `<label>${label} <select class="field-input" data-ptn="${k}"><option value="">—</option>${Object.entries(map).map(([o, l]) => `<option value="${o}"${t[k] === o ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label>`;
  const due = t.role === "alleged" && d.responseDue && !t.done.response ? `Response due ${d.responseDue}` : d.rescindBy && d.rescindBy >= today ? `Rescind by ${d.rescindBy}` : t.hearingOn && t.hearingOn >= today ? `Hearing ${t.hearingOn}` : "";
  wrap.innerHTML = `
    ${due ? `<p class="ptn-due">${e(due)}</p>` : ""}
    <div class="ptn-grid">${sel("role", "Your role", P.ROLE)}${inp("child", "Child")}${inp("childBorn", "Born", "date")}${inp("otherParent", "Other parent")}
      ${sel("married", "Parents married to each other?", { yes: "Yes", no: "No" })}${sel("acknowledged", "Acknowledgment of paternity signed?", P.YN)}${t.acknowledged === "yes" ? inp("acknowledgedOn", "Signed on", "date") : ""}
      ${inp("agencyCase", "Child support agency case number")}${inp("filedOn", "Petition filed", "date")}${inp("servedOn", "Served", "date")}${inp("testOn", "Genetic test", "date")}
      ${sel("testResult", "Test result", P.RESULT)}${inp("hearingOn", "Hearing", "date")}${inp("orderOn", "Order entered", "date")}</div>
    <h4>Steps</h4>
    <ul class="ptn-steps">${P.steps(caseData).map(s => `<li><label class="ptn-check"><input type="checkbox" data-ptn-step="${s.id}"${s.done ? " checked" : ""}> ${e(s.text)}</label></li>`).join("")}</ul>
    <div class="ptn-actions">
      <button type="button" class="btn btn-primary" data-ptn-doc="petition">Draft: petition worksheet</button>
      <button type="button" class="btn" data-ptn-doc="test">Draft: request for genetic testing</button>
      <button type="button" class="btn" data-ptn-doc="agency">Draft: letter to the child support agency</button></div>
    <div class="ptn-links">
      <button type="button" class="btn-link" data-ptn-open="parenting">Parenting plan</button>
      <button type="button" class="btn-link" data-ptn-open="support">Child support change</button>
      <button type="button" class="btn-link" data-ptn-open="name">Name change</button></div>
    <div class="ptn-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openPaternity = async function openPaternity() {
  const P = Paternity, wrap = document.createElement("div");
  wrap.className = "paternity";
  const draw = () => renderPaternity(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.ptn) done(P.set(caseData, { [x.dataset.ptn]: x.value }));
    else if (x.dataset.ptnStep) done(P.check(caseData, x.dataset.ptnStep, x.checked));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.ptnDoc) { const r = draftPaternityDoc(b.dataset.ptnDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.ptnOpen) {
      wrap.closest("dialog")?.close();
      ({ parenting: () => openParentingPlan?.(), support: () => openChildSupport?.(), name: () => openNameChange?.() })[b.dataset.ptnOpen]();
    }
  });
  await openDialog({ title: "Paternity", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
