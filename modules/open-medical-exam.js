// Function Module: Medical and mental examinations (#659). Discovery → Medical exam: each requested exam with its
// conditions, what's not settled, and the stipulation, protective-order motion and report request.
window.meEsc = function meEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.meLaw = function meLaw() { const j = getDocumentContext().jurisdiction; return (j && j.id) === "GA" ? "GA" : "US"; };
window.meOpenId = "";

/** Drafts the stipulation, the protective-order motion or the report request; returns { title } or { error } */
window.draftMedicalExam = function draftMedicalExam(id, which = "stipulation", reasons = "") {
  const e = MedicalExam.find(caseData, id);
  if (!e) return { error: `No exam ${id}.` };
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const role = ctx.activeRole || "Plaintiff", other = ctx.opposingRole || "Defendant", law = meLaw();
  const wrap = body => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${body}</div>`;
  let title, html, type;
  if (which === "report") {
    title = `Request for examiner's report (${e.examinee})`; type = "exam-report-request";
    html = wrap(MedicalExam.reportRequestHtml(e, { law, sender: ctx.activeParty || "", caseName: `${ctx.plaintiff || ""} v. ${ctx.defendant || ""}` }));
  } else if (which === "motion") {
    const t = `MOTION FOR PROTECTIVE ORDER SETTING CONDITIONS OF ${e.kind === "mental" ? "MENTAL" : "PHYSICAL"} EXAMINATION`;
    title = `Motion for protective order (exam of ${e.examinee})`; type = "motion-protective-exam";
    html = wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${MedicalExam.protectiveMotionHtml(e, { law, role, other, reasons })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, t)}`);
  } else {
    const t = `STIPULATION FOR ${e.kind === "mental" ? "MENTAL" : "PHYSICAL"} EXAMINATION`;
    title = `Exam stipulation (${e.examinee})`; type = "exam-stipulation";
    html = wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, t)}${chrome.titleBlock(t)}${MedicalExam.stipulationHtml(e, { law, role, other })}`);
  }
  createDraft(type, title, html);
  if (which === "report" && !e.reportRequestedOn) MedicalExam.edit(caseData, id, { reportRequestedOn: new Date().toISOString().slice(0, 10) });
  saveCaseState();
  return { title };
};

window.renderMedicalExam = function renderMedicalExam(wrap) {
  const law = meLaw(), fmt = d => (d ? DiscoveryResponse.formatDate(d) || d : "");
  const field = (e, k, label, type = "text", extra = "") => `<label>${label} <input class="field-input" type="${type}" data-me="${k}" value="${meEsc(e[k] || "")}"${extra}></label>`;
  wrap.innerHTML = `
    <p class="field-hint">When your physical or mental condition is in controversy, the other side can ask for an examination, by agreement or by court order for good cause (${meEsc(MedicalExam.RULES[law].exam)}). The order should set the time, place, length, scope, examiner and who may attend.</p>
    <ul class="me-list">${MedicalExam.list(caseData).map(e => `<li class="me-item" data-id="${meEsc(e.id)}">
      <details${meOpenId === e.id ? " open" : ""}><summary><strong>${meEsc(e.id)}</strong> ${meEsc(MedicalExam.KINDS[e.kind])} exam of ${meEsc(e.examinee)} · ${meEsc(MedicalExam.STATUSES[e.status])}${e.date ? ` · ${meEsc(fmt(e.date))}` : ""}</summary>
        <div class="me-fields">
          <label>Kind <select class="field-input" data-me="kind">${Object.entries(MedicalExam.KINDS).map(([k, v]) => `<option value="${k}"${e.kind === k ? " selected" : ""}>${v}</option>`).join("")}</select></label>
          <label>Status <select class="field-input" data-me="status">${Object.entries(MedicalExam.STATUSES).map(([k, v]) => `<option value="${k}"${e.status === k ? " selected" : ""}>${v}</option>`).join("")}</select></label>
          ${field(e, "condition", "Condition in controversy")}
          ${field(e, "examiner", "Examiner")}${field(e, "specialty", "Specialty")}
          ${field(e, "date", "Date", "date")}${field(e, "time", "Time")}
          ${field(e, "place", "Place")}${field(e, "hours", "Hours at most", "number", ' min="0.5" step="0.5"')}
          ${field(e, "scope", "Scope")}${field(e, "tests", e.kind === "mental" ? "Tests allowed" : "Procedures allowed")}
          ${field(e, "observer", "Who may attend")}
          <label class="me-check"><input type="checkbox" data-me="recording"${e.recording ? " checked" : ""}> May be audio-recorded</label>
          ${field(e, "reportRequestedOn", "Report asked for", "date")}${field(e, "reportReceivedOn", "Report received", "date")}
        </div>
        ${MedicalExam.missing(e).map(m => `<p class="field-hint me-missing">${meEsc(m)}</p>`).join("")}
        <div class="me-actions">
          <button type="button" class="btn btn-sm" data-me-draft="stipulation">Draft stipulation</button>
          <button type="button" class="btn btn-sm" data-me-draft="motion">Draft motion for protective order</button>
          <button type="button" class="btn btn-sm" data-me-draft="report">Ask for the report</button>
        </div>
      </details></li>`).join("") || `<li class="muted">None yet.</li>`}</ul>
    <div class="me-add"><input class="field-input" data-me-new placeholder="Who is to be examined" aria-label="Who is to be examined"><button type="button" class="btn btn-primary" data-me-add>Add exam</button></div>
    <p class="field-hint">Check your court's rules. Drafts only; this is information, not legal advice.</p>`;
};

window.openMedicalExam = async function openMedicalExam() {
  const wrap = document.createElement("div");
  wrap.className = "medical-exam";
  const draw = () => renderMedicalExam(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const k = ev.target.dataset.me;
    const id = ev.target.closest(".me-item")?.dataset.id;
    if (!k || !id) return;
    meOpenId = id;
    const out = MedicalExam.edit(caseData, id, { [k]: ev.target.type === "checkbox" ? ev.target.checked : ev.target.value });
    if (out.error) notify(out.error, "error");
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-me-add")) {
      const out = MedicalExam.add(caseData, { examinee: wrap.querySelector("[data-me-new]").value, kind: "physical" });
      if (out.error) { notify(out.error, "error"); return; }
      meOpenId = out.exam.id;
      saveCaseState();
      draw();
    } else if (btn.dataset.meDraft) {
      const id = btn.closest(".me-item").dataset.id;
      meOpenId = id;
      const out = draftMedicalExam(id, btn.dataset.meDraft);
      if (out.error) notify(out.error, "error"); else notify(`Drafted ${out.title}.`, "success");
      draw();
    }
  });
  await openDialog({ title: "Medical exam", content: withRuleSourceNote(wrap), actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
