// Function Module: Medical leave denied, or fired for taking leave (#921). The employer, FMLA eligibility, the leave
// log, the key dates and drafts. Logic in medical-leave.js.
window.fmlEsc = function fmlEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the leave request ("request"), the certification cover letter ("cert") or the Department of Labor summary ("whd") */
window.draftMedicalLeaveDoc = function draftMedicalLeaveDoc(which = "request") {
  const M = MedicalLeave;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [title, html] = which === "request" ? ["Request for medical leave or accommodation", M.requestHtml(caseData, { name })]
    : which === "cert" ? ["Cover letter for medical certification", M.certHtml(caseData, { name })]
    : which === "whd" ? ["FMLA complaint summary for the Department of Labor", M.whdHtml(caseData, { name })] : [];
  if (!title) return { error: "Document is request, cert or whd." };
  createDraft("letter", title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderMedicalLeave = function renderMedicalLeave(wrap) {
  const M = MedicalLeave, e = fmlEsc, t = M.read(caseData), E = M.eligibility(caseData), U = M.used(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : type === "num" ? ' inputmode="numeric"' : ""} class="field-input" data-fml="${k}" value="${e(type === "num" ? (t[k] || "") : t[k])}"></label>`;
  const mark = ok => (ok === true ? '<span class="fml-yes">Yes</span>' : ok === false ? '<span class="fml-no">No</span>' : '<span class="fml-unknown">Not known</span>');
  wrap.innerHTML = `
    <h4 class="fml-first">The job</h4>
    <div class="fml-grid">${inp("employer", "Employer")}${inp("state", "State (two letters)")}
      <label>Reason <select class="field-input" data-fml="reason">${Object.entries(M.REASONS).map(([k, v]) => `<option value="${k}"${t.reason === k ? " selected" : ""}>${e(v)}</option>`).join("")}</select></label>
      ${inp("employees", "About how many employees", "num")}${inp("hiredOn", "Started work", "date")}${inp("hours", "Hours worked in the last 12 months", "num")}
      <label class="fml-check"><input type="checkbox" data-fml="nearby"${t.nearby ? " checked" : ""}> 50 or more of them work within 75 miles of me</label></div>
    <div class="fml-info">
      ${t.reason === "pregnancy" ? "" : `<ul class="fml-elig">${E.checks.map(c => `<li><span>${e(c.label)}</span>${mark(c.ok)}</li>`).join("")}</ul>`}
      ${U.days ? `<div class="fml-used"><span>Leave used <strong>${U.days} days</strong> (about ${U.weeks} weeks)</span><span>Limit <strong>${U.limitWeeks} weeks</strong></span><span>Left <strong>about ${U.leftWeeks} weeks</strong></span></div>` : ""}</div>
    <h4>Key dates</h4>
    <div class="fml-grid">${inp("requestedOn", "I asked for leave", "date")}${inp("noticeOn", "Employer's eligibility notice", "date")}${inp("certAskedOn", "They asked for a certification", "date")}${inp("certSentOn", "I sent the certification", "date")}${inp("deniedOn", "Leave or accommodation denied", "date")}${inp("firedOn", "Let go", "date")}</div>
    <h4>Leave taken</h4>
    ${t.leave.length ? `<ul class="fml-list">${t.leave.map(x => `<li><span>${e(x.from)} – ${e(x.to)} · ${x.days} work day${x.days === 1 ? "" : "s"}${x.note ? ` · ${e(x.note)}` : ""}</span><button type="button" class="btn btn-sm" data-fml-remove="${e(x.id)}" aria-label="Remove leave from ${e(x.from)}">Remove</button></li>`).join("")}</ul>` : ""}
    <div class="fml-add">
      <input type="date" class="field-input" data-leave="from" aria-label="First day off">
      <input type="date" class="field-input" data-leave="to" aria-label="Last day off">
      <input class="field-input" data-leave="days" inputmode="decimal" placeholder="Work days (blank: weekdays)" aria-label="Work days off">
      <input class="field-input" data-leave="note" placeholder="Note: surgery, appointments" aria-label="Leave note">
      <button type="button" class="btn" data-fml-add-leave>Add leave</button></div>
    <div class="fml-actions">
      <button type="button" class="btn btn-primary" data-fml-doc="request">Draft: ask for leave or accommodation</button>
      <button type="button" class="btn" data-fml-doc="cert">Draft: certification cover letter</button>
      <button type="button" class="btn" data-fml-doc="whd">Draft: Department of Labor summary</button></div>
    <div class="fml-links">
      <button type="button" class="btn-link" data-fml-open="eeoc">Job discrimination charge</button>
      <button type="button" class="btn-link" data-fml-open="unemployment">Unemployment appeal</button></div>
    <div class="fml-warn">${M.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openMedicalLeave = async function openMedicalLeave() {
  const M = MedicalLeave, wrap = document.createElement("div");
  wrap.className = "medical-leave";
  const draw = () => renderMedicalLeave(wrap);
  const done = (r, whole = true) => {
    if (r && r.error) { notify(r.error, "error"); return; }
    saveCaseState();
    if (whole) { draw(); return; }
    const fresh = document.createElement("div"); renderMedicalLeave(fresh);
    ["fml-info", "fml-warn"].forEach(c => { const a = wrap.querySelector("." + c), b = fresh.querySelector("." + c); if (a && b) a.innerHTML = b.innerHTML; });
  };
  draw();
  wrap.addEventListener("input", ev => {
    const x = ev.target;
    if (x.dataset.fml && x.tagName === "INPUT" && x.type !== "checkbox" && x.type !== "date") M.set(caseData, { [x.dataset.fml]: x.value });
  });
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.fml) done(M.set(caseData, { [x.dataset.fml]: x.type === "checkbox" ? x.checked : x.value }), x.tagName !== "INPUT" || x.type === "checkbox");
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if ("fmlAddLeave" in b.dataset) { const f = {}; wrap.querySelectorAll(".fml-add [data-leave]").forEach(i => { f[i.dataset.leave] = i.value; }); done(M.addLeave(caseData, f)); }
    else if (b.dataset.fmlRemove) done(M.removeLeave(caseData, b.dataset.fmlRemove));
    else if (b.dataset.fmlDoc) { const r = draftMedicalLeaveDoc(b.dataset.fmlDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
    else if (b.dataset.fmlOpen) { wrap.closest("dialog")?.close(); ({ eeoc: () => openAgencyCharge?.(), unemployment: () => openUnemploymentAppeal?.() })[b.dataset.fmlOpen]?.(); }
  });
  await openDialog({ title: "Medical leave or pregnancy accommodation", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
