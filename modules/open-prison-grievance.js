// Function Module: Prison grievances (#890). The facility's process, each grievance and its levels, sick calls,
// witnesses and drafts. Logic in prison-grievance.js.
window.pgvEsc = function pgvEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the grievance or appeal for one grievance ("grievance", with its id), the request for grievance records
 * ("records") or the exhaustion timeline ("timeline") */
window.draftPrisonGrievanceDoc = function draftPrisonGrievanceDoc(which = "timeline", gid = "") {
  const P = PrisonGrievance;
  const name = getDocumentContext?.().activeParty?.name || "";
  let kind, title, html;
  if (which === "grievance") {
    const g = P.read(caseData).grievances.find(x => x.id === gid);
    if (!g) return { error: `No grievance ${gid}.` };
    const s = P.status(caseData, g), lv = P.read(caseData).levels[Math.min(s.level, P.read(caseData).levels.length - 1)];
    [kind, title, html] = ["letter", `${lv.name}: ${g.issue.slice(0, 40)}`, P.grievanceHtml(caseData, gid, { name })];
  } else if (which === "records") [kind, title, html] = ["letter", "Request for my grievance records", P.recordsHtml(caseData, { name })];
  else if (which === "timeline") [kind, title, html] = ["declaration", "Exhaustion of administrative remedies", P.timelineHtml(caseData, { name })];
  else return { error: "Document is grievance, records or timeline." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderPrisonGrievance = function renderPrisonGrievance(wrap) {
  const P = PrisonGrievance, e = pgvEsc, t = P.read(caseData), today = new Date().toISOString().slice(0, 10);
  const inp = (k, label) => `<label>${label} <input class="field-input" data-pgv="${k}" value="${e(t[k])}"></label>`;
  const open = t.grievances.map(g => ({ g, s: P.status(caseData, g) })).filter(x => x.s.due && x.s.due >= today && x.s.stage !== "waiting").sort((a, b) => a.s.due.localeCompare(b.s.due))[0];
  const stepRow = (g, lv, s) => {
    const st = g.steps.find(x => x.level === lv) || {};
    const f = (k, label, type = "text") => `<label class="pgv-mini">${label}<input${type === "date" ? ' type="date"' : ""} class="field-input" data-pgv-step="${e(g.id)}" data-level="${lv}" data-field="${k}" value="${e(st[k] || "")}" aria-label="${e(label)}, ${e(t.levels[lv].name)}, ${e(g.issue.slice(0, 40))}"></label>`;
    return `<div class="pgv-level"><strong>${e(t.levels[lv].name)}</strong>${f("filedOn", "Filed", "date")}${f("number", "Number")}${f("answeredOn", "Answered", "date")}
      <label class="pgv-mini">Result<select class="field-input" data-pgv-step="${e(g.id)}" data-level="${lv}" data-field="result" aria-label="Result, ${e(t.levels[lv].name)}, ${e(g.issue.slice(0, 40))}"><option value="">—</option>${Object.entries(P.RESULT).map(([o, l]) => `<option value="${o}"${st.result === o ? " selected" : ""}>${e(l)}</option>`).join("")}</select></label></div>`;
  };
  wrap.innerHTML = `
    ${open ? `<p class="pgv-due">${e(open.s.due < today ? "Late: " : "")}${e(open.s.text)}</p>` : ""}
    <div class="pgv-grid">${inp("facility", "Facility")}${inp("idNumber", "ID number")}
      <label>Grievance system <select class="field-input" data-pgv="system"><option value="">Custom</option>${Object.entries(P.SYSTEMS).map(([k, v]) => `<option value="${k}"${t.system === k ? " selected" : ""}>${e(v.label)}</option>`).join("")}</select></label></div>
    <details class="pgv-options"><summary>Levels and time limits (from the policy)</summary>
      <ul class="pgv-dates">${t.levels.map((l, i) => `<li><span>${i + 1}. ${e(l.name)}</span><span>file within <input type="number" min="1" max="365" class="field-input" style="width:4.5rem" data-pgv-lv="${i}" data-field="fileDays" value="${l.fileDays}" aria-label="Days to file ${e(l.name)}"> days · answer in <input type="number" min="1" max="365" class="field-input" style="width:4.5rem" data-pgv-lv="${i}" data-field="answerDays" value="${l.answerDays}" aria-label="Days to answer ${e(l.name)}"> days</span></li>`).join("")}</ul></details>
    <h4>Grievances</h4>
    <ul class="pgv-list">${t.grievances.map(g => {
      const s = P.status(caseData, g), late = s.due && s.due < today && ["not-filed", "appeal", "overdue"].includes(s.stage);
      const shown = Math.min(t.levels.length - 1, Math.max(s.level, ...g.steps.map(x => x.level), 0));
      return `<li><span><strong>${e(g.issue)}</strong>${g.incidentOn ? ` · ${e(g.incidentOn)}` : ""}${g.people ? ` · ${e(g.people)}` : ""}</span>
        <p class="pgv-status${s.stage === "exhausted" ? " is-exhausted" : late ? " is-late" : ""}">${e(s.text)}</p>
        <div class="pgv-levels">${Array.from({ length: shown + 1 }, (_, lv) => stepRow(g, lv, s)).join("")}</div>
        <div class="pgv-row-actions"><button type="button" class="btn btn-sm" data-pgv-draft="${e(g.id)}">Draft: ${e(t.levels[Math.min(s.level, t.levels.length - 1)].name)}</button>
        <button type="button" class="btn btn-sm" data-pgv-remove="grievances:${e(g.id)}" aria-label="Remove ${e(g.issue.slice(0, 40))}">Remove</button></div></li>`;
    }).join("") || '<li class="field-hint">None yet. Add one for each problem: medical care, use of force, conditions, property, retaliation.</li>'}</ul>
    <div class="pgv-add" data-group="grievance"><input class="field-input pgv-span" data-new="issue" placeholder="What happened (for example, denied insulin for two days)" aria-label="What happened"><input type="date" class="field-input" data-new="incidentOn" aria-label="Incident date"><input class="field-input" data-new="people" placeholder="Staff involved" aria-label="Staff involved"><button type="button" class="btn" data-pgv-add="grievance">Add grievance</button></div>
    <h4>Sick-call and other requests</h4>
    <ul class="pgv-list">${t.sickCalls.map(x => `<li><span>${x.on ? `${e(x.on)} · ` : ""}${e(x.request)}${x.answer ? ` · <em>${e(x.answer)}</em>` : ""}</span><button type="button" class="btn btn-sm" data-pgv-remove="sickCalls:${e(x.id)}" aria-label="Remove request ${e(x.request.slice(0, 40))}">Remove</button></li>`).join("") || '<li class="field-hint">Log each request slip: the date, what you asked for and the answer.</li>'}</ul>
    <div class="pgv-add" data-group="sickCalls"><input type="date" class="field-input" data-new="on" aria-label="Request date"><input class="field-input" data-new="request" placeholder="What you asked for" aria-label="What you asked for"><input class="field-input" data-new="answer" placeholder="Answer" aria-label="Answer"><button type="button" class="btn" data-pgv-add="sickCalls">Add request</button></div>
    <h4>Witnesses</h4>
    <ul class="pgv-list">${t.witnesses.map(x => `<li><span><strong>${e(x.name)}</strong>${x.number ? ` · No. ${e(x.number)}` : ""}${x.saw ? ` · ${e(x.saw)}` : ""}</span><button type="button" class="btn btn-sm" data-pgv-remove="witnesses:${e(x.id)}" aria-label="Remove ${e(x.name)}">Remove</button></li>`).join("") || '<li class="field-hint">People who saw what happened, with their ID numbers (people move).</li>'}</ul>
    <div class="pgv-add" data-group="witnesses"><input class="field-input" data-new="name" placeholder="Name" aria-label="Witness name"><input class="field-input" data-new="number" placeholder="ID number" aria-label="Witness ID number"><input class="field-input" data-new="saw" placeholder="What they saw" aria-label="What they saw"><button type="button" class="btn" data-pgv-add="witnesses">Add witness</button></div>
    <div class="pgv-actions">
      <button type="button" class="btn btn-primary" data-pgv-doc="timeline">Draft: exhaustion timeline</button>
      <button type="button" class="btn" data-pgv-doc="records">Draft: request for grievance records</button></div>
    <div class="pgv-links">
      <button type="button" class="btn-link" data-pgv-open="journal">Incident journal</button>
      <button type="button" class="btn-link" data-pgv-open="police">Police misconduct</button>
      <button type="button" class="btn-link" data-pgv-open="waiver">Fee waiver</button>
      <button type="button" class="btn-link" data-pgv-open="counsel">Ask for appointed counsel</button></div>
    <div class="pgv-warn">${P.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>`;
};

window.openPrisonGrievance = async function openPrisonGrievance() {
  const P = PrisonGrievance, wrap = document.createElement("div");
  wrap.className = "prison-grievance";
  const draw = () => renderPrisonGrievance(wrap);
  const done = r => { if (r && r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => {
    const x = ev.target;
    if (x.dataset.pgv) done(P.set(caseData, { [x.dataset.pgv]: x.value }));
    else if (x.dataset.pgvStep) done(P.setStep(caseData, x.dataset.pgvStep, x.dataset.level, { [x.dataset.field]: x.value }));
    else if (x.dataset.pgvLv) {
      const levels = P.read(caseData).levels; levels[Number(x.dataset.pgvLv)][x.dataset.field] = x.value;
      done(P.set(caseData, { levels }));
    }
  });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    const drafted = r => (r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"));
    if (b.dataset.pgvDoc) drafted(draftPrisonGrievanceDoc(b.dataset.pgvDoc));
    else if (b.dataset.pgvDraft) drafted(draftPrisonGrievanceDoc("grievance", b.dataset.pgvDraft));
    else if (b.dataset.pgvAdd) {
      const f = {}; b.closest(".pgv-add").querySelectorAll("[data-new]").forEach(i => { f[i.dataset.new] = i.value; });
      done(b.dataset.pgvAdd === "grievance" ? P.addGrievance(caseData, f) : P.add(caseData, b.dataset.pgvAdd, f));
    }
    else if (b.dataset.pgvRemove) { const [g, rid] = b.dataset.pgvRemove.split(":"); done(P.remove(caseData, g, rid)); }
    else if (b.dataset.pgvOpen) {
      wrap.closest("dialog")?.close();
      ({ journal: () => openIncidentJournal?.(), police: () => openPoliceMisconduct?.(), waiver: () => openFeeWaiver?.(), counsel: () => openAppointCounsel?.() })[b.dataset.pgvOpen]();
    }
  });
  await openDialog({ title: "Prison or jail grievances", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
