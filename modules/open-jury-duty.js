// Function Module: Jury duty (#969). The summons, a postponement or excuse request with proof (exhibits), the court's
// answer, a missed-summons notice, and drafts. Logic in jury-duty.js.
window.jdyEsc = function jdyEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the postponement or excuse request ("request"), a letter to the employer ("employer") or a missed-summons response ("missed") */
window.draftJuryDutyDoc = function draftJuryDutyDoc(which = "request") {
  const J = JuryDuty, t = J.read(caseData), name = getDocumentContext?.().activeParty?.name || "";
  const label = u => journalExhibitLabel?.(u) || "(removed)";
  if (which === "request" && t.request === "none") return { error: "Choose postpone or excuse first." };
  const [title, html] = which === "request" ? [`Jury duty ${t.request === "excuse" ? "excuse" : "postponement"} request`, J.requestHtml(caseData, { name, label })]
    : which === "employer" ? ["Jury service letter to employer", J.employerHtml(caseData, { name })]
    : which === "missed" ? ["Response to missed jury duty notice", J.missedHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is request, employer or missed." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

/** Files the summons, a doctor's note or other proof as exhibits tagged jury-duty */
window.addJuryDutyProof = async function addJuryDutyProof(files) {
  const J = JuryDuty;
  if (!files?.length) return 0;
  const before = new Set(CaseDocs.exhibits(caseData).map(e => journalExhibitUid(e)));
  await handleFiles([...files], "exhibits");
  const added = CaseDocs.exhibits(caseData).filter(e => !before.has(journalExhibitUid(e)));
  const reason = J.read(caseData).reason;
  for (const ex of added) { CaseDocs.addTag(caseData, ex, J.TAG); ex.juryDuty = { reason, at: new Date().toISOString() }; }
  J.attachProof(caseData, added.map(e => journalExhibitUid(e)));
  saveCaseState();
  renderAll();
  return added.length;
};

window.renderJuryDuty = function renderJuryDuty(wrap) {
  const J = JuryDuty, e = jdyEsc, t = J.read(caseData), R = J.REASONS[t.reason], on = J.serveOn(t);
  const txt = (k, l, ph = "") => `<label>${l} <input class="field-input" data-jdy="${k}" value="${e(t[k])}"${ph ? ` placeholder="${e(ph)}"` : ""}></label>`;
  const d = (k, l) => `<label>${l} <input type="date" class="field-input" data-jdy="${k}" value="${e(t[k])}"></label>`;
  const sel = (k, l, map, blank) => `<label>${l} <select class="field-input" data-jdy="${k}">${blank ? `<option value="">${blank}</option>` : ""}${Object.entries(map).map(([v, x]) => `<option value="${v}"${v === t[k] ? " selected" : ""}>${e(typeof x === "string" ? x : x.label)}</option>`).join("")}</select></label>`;
  wrap.innerHTML = `
    <h4 class="jdy-first">The summons</h4>
    <div class="jdy-grid">${txt("court", "Court")}${txt("jurorNo", "Juror number")}${d("reportOn", "Report on")}${d("replyBy", "Reply by")}${txt("state", "State", "TX")}</div>
    ${on ? `<p class="jdy-on">${t.request === "excuse" && t.answer === "granted" ? "Excused." : `Report on <strong>${e(on)}</strong>.`}</p>` : ""}
    <h4>Your request</h4>
    <div class="jdy-reqs" role="radiogroup" aria-label="Request">${Object.entries(J.REQUESTS).map(([k, v]) => `<label class="jdy-req${k === t.request ? " jdy-on-req" : ""}"><input type="radio" name="jdy-request" data-jdy="request" value="${k}"${k === t.request ? " checked" : ""}> ${e(v)}</label>`).join("")}</div>
    ${t.request !== "none" ? `<div class="jdy-grid">${sel("reason", "Reason", J.REASONS, "(choose)")}${t.request === "postpone" ? d("preferFrom", "Available from") + d("preferTo", "Available until") : ""}${d("sentOn", "Sent on")}${sel("answer", "Court's answer", J.ANSWERS)}${d("answeredOn", "Answered on")}${t.request === "postpone" ? d("newReportOn", "New report date") : ""}</div>
    ${R && R.proof ? `<p class="jdy-plain">Proof that helps: ${e(R.proof)}.</p>` : ""}` : ""}
    <div class="jdy-proof"><span>${t.proof.length ? `<strong>Added: ${t.proof.map(u => e(journalExhibitLabel?.(u) || "(removed)")).join(", ")}</strong>` : "Add the summons and any proof."}</span>
      <label class="btn btn-sm">Add files<input type="file" multiple hidden class="jdy-files" aria-label="Jury duty files"></label></div>
    <h4>Work</h4>
    <div class="jdy-grid">${txt("employer", "Employer")}</div>
    <h4>Missed it?</h4>
    <div class="jdy-grid"><label class="jdy-check"><input type="checkbox" data-jdy="missed"${t.missed ? " checked" : ""}> I missed my report date</label>${t.missed ? d("missedNoticeOn", "Notice dated") + d("hearingOn", "Court date on the notice") : ""}</div>
    <div class="jdy-actions">${t.request !== "none" ? `<button type="button" class="btn btn-primary" data-jdy-doc="request">Draft: ${t.request === "excuse" ? "excuse" : "postponement"} request</button>` : ""}<button type="button" class="btn" data-jdy-doc="employer">Draft: letter to employer</button>${t.missed ? `<button type="button" class="btn" data-jdy-doc="missed">Draft: response to missed jury duty</button>` : ""}</div>
    <div class="jdy-links"><button type="button" class="btn-link" data-jdy-open="deadlines">Deadlines</button><button type="button" class="btn-link" data-jdy-open="calendar">Court calendar</button></div>
    <div class="jdy-warn">${J.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openJuryDuty = async function openJuryDuty() {
  const J = JuryDuty, wrap = document.createElement("div");
  wrap.className = "jury-duty";
  const draw = () => renderJuryDuty(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", async ev => {
    const x = ev.target;
    if (x.matches(".jdy-files")) { const n = await addJuryDutyProof(x.files); notify(`Added ${n} file${n === 1 ? "" : "s"}.`, "info"); draw(); return; }
    if (x.dataset.jdy) done(J.set(caseData, { [x.dataset.jdy]: x.type === "checkbox" ? x.checked : x.value }));
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.jdyDoc) { const r = draftJuryDutyDoc(b.dataset.jdyDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.jdyOpen) { wrap.closest("dialog")?.close(); ({ deadlines: () => openDeadlines?.(), calendar: () => (window.openCourtDay || window.openDeadlines)?.() })[b.dataset.jdyOpen]?.(); }
  });
  await openDialog({ title: "Jury duty", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
