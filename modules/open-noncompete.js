// Function Module: Noncompete or nonsolicit agreement (#990). The agreement, quoted clauses, the job change, a letter
// received, documents (exhibits) and drafts. Logic in noncompete.js.
window.ncpEsc = function ncpEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts a reply to a cease-and-desist ("reply"), a request for the signed agreement ("copy") or lawyer questions ("questions") */
window.draftNoncompeteDoc = function draftNoncompeteDoc(which = "reply") {
  const N = Noncompete, t = N.read(caseData), name = getDocumentContext?.().activeParty?.name || "", who = t.employer || "former employer";
  const [title, html] = which === "reply" ? [`Reply to ${who}'s letter`, N.replyHtml(caseData, { name })]
    : which === "copy" ? [`Request for my agreements: ${who}`, N.copyHtml(caseData, { name })]
    : which === "questions" ? ["Noncompete: questions for a lawyer", N.questionsHtml(caseData, {})] : [];
  if (!title) return { error: "Document is reply, copy or questions." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the agreement, offer letter, the cease-and-desist and the new job offer as exhibits tagged noncompete */
window.addNoncompeteDocs = async function addNoncompeteDocs(files) {
  const N = Noncompete;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const employer = N.read(caseData).employer;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, N.TAG); ex.noncompete = { employer, at: new Date().toISOString() }; }
  N.attachDocs(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderNoncompete = function renderNoncompete(wrap) {
  const N = Noncompete, e = ncpEsc, t = N.read(caseData), A = N.analysis(caseData);
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-ncp="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-ncp="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map) => `<label>${l} <select class="field-input" data-ncp="${k}">${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(x)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="ncp-first">The agreement</h4>
    <div class="ncp-grid">${txt("employer", "Former employer")}${txt("state", "State where you work", "Texas")}${sel("kind", "Kind", N.KINDS)}${d("signedOn", "Signed on")}${sel("consideration", "How it was signed", N.CONSIDERATION)}
      <label>Length (months) <input class="field-input" inputmode="numeric" data-ncp="months" value="${t.months || ""}" placeholder="12"></label>${txt("area", "Area", "50 miles of any office")}${txt("scope", "Work restricted", "Selling to any customer I served")}
      <label>Yearly pay ($) <input class="field-input" inputmode="decimal" data-ncp="salary" value="${t.salary ? (t.salary / 100).toFixed(0) : ""}"></label>${d("endedOn", "Job ended")}</div>
    ${A.until ? `<p class="ncp-total">If enforceable, it runs until <strong>${e(A.until)}</strong></p>` : ""}
    <h4>The clauses, word for word</h4>
    <ul class="ncp-list">${t.clauses.map(x => `<li><span>${x.section ? `<strong>${e(x.section)}</strong>: ` : ""}“${e(x.text)}”</span><button type="button" class="btn btn-sm" data-ncp-del="${e(x.id)}" aria-label="Remove ${e(x.id)}">Remove</button></li>`).join("") || `<li class="ncp-empty">None yet.</li>`}</ul>
    <div class="ncp-add"><input class="field-input ncp-section" id="ncpSection" placeholder="Section 7(b)" aria-label="Section"><textarea class="field-input" rows="2" id="ncpText" placeholder="For twelve months after employment ends, Employee shall not..." aria-label="Clause text"></textarea><button type="button" class="btn btn-sm" data-ncp-act="clause">Add</button></div>
    <h4>New job and their letter</h4>
    <div class="ncp-grid">${txt("newEmployer", "New employer")}${txt("newRole", "New role")}${d("startsOn", "Starts on")}${d("letterOn", "Letter received")}${d("replyBy", "Reply by (their date)")}${d("repliedOn", "Replied on")}</div>
    <div class="ncp-docs"><span>${t.docs.length ? `<strong>Documents: ${t.docs.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the signed agreement, the offer letter, any cease-and-desist letter and the new job offer."}</span>
      <label class="btn btn-sm">Add documents<input type="file" multiple hidden class="ncp-files" aria-label="Noncompete documents"></label></div>
    <div class="ncp-actions">${t.letterOn ? `<button type="button" class="btn btn-primary" data-ncp-doc="reply">Draft: reply to their letter</button>` : ""}<button type="button" class="btn${t.letterOn ? "" : " btn-primary"}" data-ncp-doc="copy">Draft: ask for my agreements</button><button type="button" class="btn" data-ncp-doc="questions">Draft: questions for a lawyer</button></div>
    <div class="ncp-links"><button type="button" class="btn-link" data-ncp-open="severance">Severance agreement</button><button type="button" class="btn-link" data-ncp-open="consult">Lawyer consult packet</button><button type="button" class="btn-link" data-ncp-open="deadlines">Deadlines</button></div>
    <div class="ncp-warn">${N.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openNoncompete = async function openNoncompete() {
  const N = Noncompete, wrap = document.createElement("div");
  wrap.className = "noncompete";
  const draw = () => renderNoncompete(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".ncp-files")) { const n = await addNoncompeteDocs(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.ncp) done(N.set(caseData, { [x.dataset.ncp]: x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.ncpAct === "clause") done(N.addClause(caseData, { section: wrap.querySelector("#ncpSection").value, text: wrap.querySelector("#ncpText").value }));
    else if (b.dataset.ncpDel) done(N.removeClause(caseData, b.dataset.ncpDel));
    else if (b.dataset.ncpDoc) { const r = draftNoncompeteDoc(b.dataset.ncpDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.ncpOpen) { wrap.closest("dialog")?.close(); ({ severance: () => openSeverance?.(), consult: () => openConsultPacket?.(), deadlines: () => openDeadlines?.() })[b.dataset.ncpOpen]?.(); }
  });
  await openDialog({ title: "Noncompete or nonsolicit agreement", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
