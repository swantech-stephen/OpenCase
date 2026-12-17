// Function Module: School discipline (#861). The incident, the hearing, the student's rights, IEP/504 protections,
// the decision and the appeal, with drafts. Logic in school-discipline.js.
window.sdxEsc = function sdxEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the evidence request ("evidence"), a request to postpone ("postpone"), the student's statement ("statement") or the appeal ("appeal") */
window.draftSchoolDisciplineDoc = function draftSchoolDisciplineDoc(which = "evidence") {
  const S = SchoolDiscipline;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "evidence" ? ["Request for the evidence before the discipline hearing", S.evidenceRequestHtml(caseData, { name })]
    : which === "postpone" ? ["Request to postpone the discipline hearing", S.postponeHtml(caseData, { name })]
    : which === "statement" ? ["Student's written statement", S.statementHtml(caseData, { name })]
    : which === "appeal" ? ["Appeal of school discipline decision", S.appealHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is evidence, postpone, statement or appeal." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderSchoolDiscipline = function renderSchoolDiscipline(wrap) {
  const S = SchoolDiscipline, e = sdxEsc, t = S.read(caseData), d = S.dates(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "number" ? ' type="number" min="0"' : ""} class="field-input" data-sdx="${k}" value="${e(t[k] || (type === "number" ? "" : ""))}"></label>`;
  const sel = (k, label, map) => `<label>${label} <select class="field-input" data-sdx="${k}"><option value="">—</option>${Object.entries(map).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(typeof l === "string" ? l : l.label)}</option>`).join("")}</select></label>`;
  const due = !t.decisionOn && t.hearingOn ? ["Hearing", t.hearingOn] : d.appealBy && !t.appealFiledOn ? ["Appeal by", d.appealBy] : null;
  wrap.innerHTML = `
    ${due ? `<p class="sdx-due">${due[0]} ${e(due[1])}</p>` : ""}
    <div class="sdx-grid">
      ${sel("action", "What the school is doing", S.ACTIONS)}${inp("daysOut", "Days out of school", "number")}
      ${inp("student", "Student")}${inp("grade", "Grade")}${inp("school", "School")}${inp("district", "District")}
      ${inp("incidentOn", "Incident date", "date")}${inp("noticeOn", "Notice received", "date")}${inp("removalOn", "First day out of school", "date")}
      ${inp("charge", "What the school says happened")}${inp("codeSection", "Code of conduct section")}</div>
    <label class="sdx-wide">The student's side, in short <textarea class="field-input" rows="2" data-sdx="incident">${e(t.incident)}</textarea></label>
    ${sel("plan", "Disability plan", S.PLANS)}
    <h4>Hearing and decision</h4>
    <div class="sdx-grid">
      ${inp("hearingOn", "Hearing date", "date")}${inp("decider", "Who decides")}${inp("evidenceAskedOn", "Asked for the evidence", "date")}${inp("recordsAskedOn", "Asked for the records", "date")}
      ${t.plan ? `${inp("mdrOn", "Manifestation review held", "date")}${sel("mdrResult", "Behavior caused by the disability?", S.MDR)}` : ""}
      ${inp("decisionOn", "Decision dated", "date")}${sel("result", "Decision", S.RESULTS)}${inp("appealDays", "Days to appeal (from the letter)", "number")}${inp("appealFiledOn", "Appeal sent", "date")}</div>
    <ul class="sdx-dates">${d.mdrBy ? `<li><span>Manifestation review by about</span> <strong>${e(d.mdrBy)}</strong></li>` : ""}${d.appealBy ? `<li><span>Appeal by</span> <strong>${e(d.appealBy)}</strong></li>` : ""}</ul>
    <details class="sdx-options"><summary>Getting ready for the hearing</summary><ul>${S.PREP.map(x => `<li>${e(x)}</li>`).join("")}</ul></details>
    <div class="sdx-actions">
      <button type="button" class="btn btn-primary" data-sdx-doc="evidence">Draft: ask for the evidence</button>
      <button type="button" class="btn" data-sdx-doc="postpone">Draft: ask to postpone</button>
      <button type="button" class="btn" data-sdx-doc="statement">Draft: student's statement</button>
      ${t.decisionOn ? '<button type="button" class="btn" data-sdx-doc="appeal">Draft: appeal to the board</button>' : ""}
      ${t.plan ? '<button type="button" class="btn-link" data-sdx-open="sped">Special education</button>' : ""}
    </div>
    <div class="sdx-warn">${S.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openSchoolDiscipline = async function openSchoolDiscipline() {
  const S = SchoolDiscipline, wrap = document.createElement("div");
  wrap.className = "school-discipline";
  const draw = () => renderSchoolDiscipline(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.sdx) done(S.set(caseData, { [x.dataset.sdx]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.sdxDoc) { const r = draftSchoolDisciplineDoc(b.dataset.sdxDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.sdxOpen === "sped") { wrap.closest("dialog")?.close(); openSpecialEducation?.(); }
  });
  await openDialog({ title: "School discipline", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
