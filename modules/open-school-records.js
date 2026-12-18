// Function Module: School records request and correction (FERPA) (#1042). Requests, disputed records, a disclosure
// without consent, documents (exhibits) and drafts. Logic in school-records.js.
window.ferEsc = function ferEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a records request ("request"), a request to amend ("amend"), a hearing request ("hearing") or a complaint ("complaint") */
window.draftSchoolRecordsDoc = function draftSchoolRecordsDoc(which = "request") {
  const S = SchoolRecords, name = getDocumentContext?.().activeParty?.name || "";
  const map = { request: ["Request to inspect school records", S.requestHtml], amend: ["Request to amend school records", S.amendHtml], hearing: ["Request for a FERPA hearing", S.hearingHtml], complaint: ["FERPA complaint", S.complaintHtml] };
  if (!map[which]) return { error: "Document is request, amend, hearing or complaint." };
  const [title, fn] = map[which];
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${fn(caseData, { name })}</div>`);
  saveCaseState();
  return { title };
};

/** Files the records, letters and the school's answers as exhibits tagged school-records */
window.addSchoolRecordsDocs = async function addSchoolRecordsDocs(files) {
  const S = SchoolRecords;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  for (const ex of added) { CaseDocs.addTag(caseData, ex, S.TAG); ex.schoolRecords = { at: new Date().toISOString() }; }
  S.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderSchoolRecords = function renderSchoolRecords(wrap) {
  const S = SchoolRecords, e = ferEsc, s = S.read(caseData), A = S.analysis(caseData);
  const opts = (map, cur) => Object.entries(map).map(([v, x]) => `<option value="${v}"${v === cur ? " selected" : ""}>${e(x)}</option>`).join("");
  const f = (k, l, type = "text") => `<label class="fer-mini">${l}<input${type === "date" ? ' type="date"' : ""} class="field-input" data-fer-field="${k}" value="${e(s[k])}"></label>`;
  const flag = (on, x) => (on ? ` <em class="fer-near">${x}</em>` : "");
  wrap.innerHTML = `
    <div class="fer-fields">${f("student", "Student")}${f("school", "School")}${f("district", "District")}<label class="fer-check"><input type="checkbox" data-fer-field="adultStudent"${s.adultStudent ? " checked" : ""}> Student is 18 or in college</label></div>
    <h4>Records requests${flag(A.late, `${A.late} past ${S.ACCESS_DAYS} days`)}</h4>
    <ul class="fer-list">${A.requests.map(r => `<li><div class="fer-row"><span><strong>${e(r.id)}</strong> ${e(r.askedOn)} ${e(r.what)}${r.receivedOn ? "" : ` <em class="fer-near">due ${e(r.dueOn)}</em>`}</span>
      <label class="fer-mini">Received<input type="date" class="field-input" data-fer-recv="${e(r.id)}" value="${e(r.receivedOn)}"></label>
      <button type="button" class="btn btn-sm" data-fer-del="${e(r.id)}" aria-label="Remove ${e(r.id)}">Remove</button></div></li>`).join("") || `<li class="fer-empty">None yet.</li>`}</ul>
    <div class="fer-add"><label class="fer-mini">Asked on<input type="date" class="field-input" id="ferAsked"></label><input class="field-input" id="ferWhat" placeholder="What (blank for all records)" aria-label="Records asked for">
      <button type="button" class="btn btn-sm" data-fer-act="request">Add</button></div>
    <h4>Records to correct${flag(A.refusedNoHearing, "refused without hearing")}${flag(A.noStatement, "add your statement")}</h4>
    <ul class="fer-list">${s.disputes.map(d => `<li><div class="fer-row"><span><strong>${e(d.id)}</strong> ${e(d.record)}${d.why ? `: ${e(d.why)}` : ""}</span>
      <label class="fer-mini">School's answer<select class="field-input" data-fer-ans="${e(d.id)}">${opts(S.ANSWERS, d.answer)}</select></label>
      <label class="fer-check"><input type="checkbox" data-fer-stmt="${e(d.id)}"${d.statementFiled ? " checked" : ""}> Statement filed</label>
      <button type="button" class="btn btn-sm" data-fer-del="${e(d.id)}" aria-label="Remove ${e(d.id)}">Remove</button></div></li>`).join("") || `<li class="fer-empty">None yet.</li>`}</ul>
    <div class="fer-add"><input class="field-input" id="ferRecord" placeholder="The record" aria-label="Record to correct"><input class="field-input" id="ferWhy" placeholder="Why it's wrong" aria-label="Why it's wrong">
      <input class="field-input" id="ferAsk" placeholder="Correction asked" aria-label="Correction asked"><button type="button" class="btn btn-sm" data-fer-act="dispute">Add</button></div>
    <h4>Shared without consent</h4>
    <div class="fer-fields">${f("disclosedOn", "When (or when you learned)", "date")}${f("disclosure", "What was shared, with whom")}</div>
    <div class="fer-docs"><span>${s.docs.length ? `<strong>Documents: ${s.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the records you got, your letters and the school's answers."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="fer-files" aria-label="School records documents"></label></div>
    <div class="fer-actions"><button type="button" class="btn btn-primary" data-fer-doc="request">Draft: records request</button><button type="button" class="btn" data-fer-doc="amend">Draft: request to amend</button><button type="button" class="btn" data-fer-doc="hearing">Draft: hearing request</button><button type="button" class="btn" data-fer-doc="complaint">Draft: complaint</button></div>
    <div class="fer-links"><button type="button" class="btn-link" data-fer-open="sped">Special education</button><button type="button" class="btn-link" data-fer-open="discipline">School discipline</button><button type="button" class="btn-link" data-fer-open="deadlines">Deadlines</button></div>
    <div class="fer-warn">${S.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openSchoolRecords = async function openSchoolRecords() {
  const S = SchoolRecords, wrap = document.createElement("div");
  wrap.className = "school-records";
  const draw = () => renderSchoolRecords(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  const v = id => wrap.querySelector(`#${id}`)?.value || "";
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".fer-files")) { const n = await addSchoolRecordsDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.ferRecv) done(S.updateRequest(caseData, x.dataset.ferRecv, { receivedOn: x.value }));
    else if (x.dataset.ferAns) done(S.updateDispute(caseData, x.dataset.ferAns, { answer: x.value }));
    else if (x.dataset.ferStmt) done(S.updateDispute(caseData, x.dataset.ferStmt, { statementFiled: x.checked }));
    else if (x.dataset.ferField) done(S.set(caseData, { [x.dataset.ferField]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.ferAct) {
      const r = b.dataset.ferAct === "request" ? S.addRequest(caseData, { askedOn: v("ferAsked"), what: v("ferWhat") }) : S.addDispute(caseData, { record: v("ferRecord"), why: v("ferWhy"), asked: v("ferAsk") });
      if (r.error) return notify(r.error, "error");
      saveCaseState(); draw();
    }
    else if (b.dataset.ferDel) done(S.remove(caseData, b.dataset.ferDel));
    else if (b.dataset.ferDoc) { const r = draftSchoolRecordsDoc(b.dataset.ferDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.ferOpen) { wrap.closest("dialog")?.close(); ({ sped: () => openSpecialEducation?.(), discipline: () => openSchoolDiscipline?.(), deadlines: () => openDeadlines?.() })[b.dataset.ferOpen]?.(); }
  });
  await openDialog({ title: "School records (FERPA)", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
