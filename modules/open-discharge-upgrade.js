// Function Module: Military discharge upgrade (#1037). Service, conditions, records, applications, documents (exhibits)
// and drafts. Logic in discharge-upgrade.js.
window.dsuEsc = function dsuEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts an SF-180 records request ("records"), a personal statement outline ("statement") or an application cover letter ("application") */
window.draftDischargeDoc = function draftDischargeDoc(which = "application") {
  const D = DischargeUpgrade, name = getDocumentContext?.().activeParty?.name || "";
  const map = { records: ["Military records request (SF-180)", D.recordsHtml], statement: ["Personal statement for discharge upgrade", D.statementHtml], application: ["Discharge upgrade application", D.applicationHtml] };
  if (!map[which]) return { error: "Document is records, statement or application." };
  const [title, fn] = map[which];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name })}</div>`);
  saveCaseState();
  return { title };
};

/** Files the DD-214, records, decisions and character letters as exhibits tagged discharge-upgrade */
window.addDischargeDocs = async function addDischargeDocs(files) {
  const D = DischargeUpgrade;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, D.TAG); ex.dischargeUpgrade = { at: new Date().toISOString() }; }
  D.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderDischargeUpgrade = function renderDischargeUpgrade(wrap) {
  const D = DischargeUpgrade, e = dsuEsc, t = D.read(caseData), A = D.analysis(caseData);
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(typeof x === "string" ? x : x.label)}</option>`).join("");
  const f = (k, l, type = "text") => `<label class="dsu-mini">${l}<input${type === "date" ? ' type="date"' : ""} class="field-input" data-dsu-field="${k}" value="${e(t[k])}"></label>`;
  const group = (k, map) => Object.entries(map).map(([c, l]) => `<label class="dsu-check"><input type="checkbox" data-dsu-group="${k}" data-dsu-key="${c}"${t[k][c] ? " checked" : ""}> ${e(l)}</label>`).join("");
  wrap.innerHTML = `
    <div class="dsu-fields"><label class="dsu-mini">Branch<select class="field-input" data-dsu-field="branch">${opts(D.BRANCHES, t.branch)}</select></label>${f("enteredOn", "Entered", "date")}${f("separatedOn", "Separated", "date")}
      <label class="dsu-mini">Characterization<select class="field-input" data-dsu-field="characterization">${opts(D.CHARACTER, t.characterization)}</select></label>${f("reason", "Narrative reason")}${f("codes", "Separation and reenlistment codes")}
      <label class="dsu-check"><input type="checkbox" data-dsu-field="courtMartial"${t.courtMartial ? " checked" : ""}> From a court-martial</label></div>
    <p class="dsu-total">Apply to: <strong>${e(A.boardName)}</strong> (${e(A.form)})${A.drbBy && A.drbOpen && !A.courtMartial ? `. Review board limit ${e(A.drbBy)}${A.drbSoon ? ` <em class="dsu-near">within a year</em>` : ""}` : ""}${A.liberal ? ` <em class="dsu-near">liberal consideration</em>` : ""}</p>
    <fieldset class="dsu-set"><legend>Conditions that may have played a part</legend>${group("conditions", D.CONDITIONS)}</fieldset>
    <fieldset class="dsu-set"><legend>Records I have</legend>${group("records", D.RECORDS)}${f("requestedOn", "Asked for records on", "date")}</fieldset>
    <h4>Applications</h4>
    <ul class="dsu-list">${t.applications.map(x => `<li><div class="dsu-row"><span><strong>${e(x.id)}</strong> ${e(D.BOARDS[x.board])}${x.filedOn ? `, filed ${e(x.filedOn)}` : ""}</span>
      <span><label class="dsu-mini">Result<select class="field-input" data-dsu-app="${e(x.id)}" data-dsu-key="result">${opts(D.RESULTS, x.result)}</select></label> <button type="button" class="btn btn-sm" data-dsu-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></span></div></li>`).join("") || `<li class="dsu-empty">None yet.</li>`}</ul>
    <div class="dsu-add"><label class="dsu-mini">Board<select class="field-input" id="dsuBoard">${opts(D.BOARDS, A.board)}</select></label><label class="dsu-mini">Filed on<input type="date" class="field-input" id="dsuFiled"></label><button type="button" class="btn btn-sm" data-dsu-act="app">Add</button></div>
    <div class="dsu-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the DD-214, service and medical records, board decisions and character letters."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="dsu-files" aria-label="Discharge upgrade documents"></label></div>
    <div class="dsu-actions"><button type="button" class="btn btn-primary" data-dsu-doc="application">Draft: application cover letter</button><button type="button" class="btn" data-dsu-doc="statement">Draft: personal statement outline</button><button type="button" class="btn" data-dsu-doc="records">Draft: records request (SF-180)</button></div>
    <div class="dsu-links"><button type="button" class="btn-link" data-dsu-open="va">VA benefits decision review</button><button type="button" class="btn-link" data-dsu-open="deadlines">Deadlines</button></div>
    <div class="dsu-warn">${D.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openDischargeUpgrade = async function openDischargeUpgrade() {
  const D = DischargeUpgrade, wrap = document.createElement("div");
  wrap.className = "discharge-upgrade";
  const draw = () => renderDischargeUpgrade(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`)?.value || "";
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".dsu-files")) { const n = await addDischargeDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.dsuGroup) done(D.set(caseData, { [x.dataset.dsuGroup]: { [x.dataset.dsuKey]: x.checked } }));
    else if (x.dataset.dsuApp) done(D.updateApplication(caseData, x.dataset.dsuApp, { [x.dataset.dsuKey]: x.value }));
    else if (x.dataset.dsuField) done(D.set(caseData, { [x.dataset.dsuField]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.dsuAct) {
      const r = D.addApplication(caseData, { board: v("dsuBoard"), filedOn: v("dsuFiled") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    }
    else if (b.dataset.dsuDel) done(D.removeApplication(caseData, b.dataset.dsuDel));
    else if (b.dataset.dsuDoc) { const r = draftDischargeDoc(b.dataset.dsuDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.dsuOpen) { wrap.closest("dialog")?.close(); ({ va: () => openVaAppeal?.(), deadlines: () => openDeadlines?.() })[b.dataset.dsuOpen]?.(); }
  });
  await openDialog({ title: "Military discharge upgrade", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
