// Function Module: Special education (#837). The child and school, dated requests, deadlines, a log of meetings and
// calls, and drafts of requests, a disagreement letter and a complaint outline. Logic in special-education.js.
window.spedEsc = function spedEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };

/** Drafts the evaluation request ("eval"), records request ("records"), meeting request ("meeting"), disagreement ("disagree") or complaint outline ("complaint") */
window.draftSpecialEdDoc = function draftSpecialEdDoc(which = "eval") {
  const S = SpecialEducation;
  const name = getDocumentContext?.().activeParty?.name || "";
  const [kind, title, html] = which === "eval" ? ["letter", "Request for a special education evaluation", S.evalRequestHtml(caseData, { name })]
    : which === "records" ? ["letter", "Request for educational records", S.recordsRequestHtml(caseData, { name })]
    : which === "meeting" ? ["letter", "Request for an IEP or 504 meeting", S.meetingRequestHtml(caseData, { name })]
    : which === "disagree" ? ["letter", "Letter disagreeing with the school's decision", S.disagreeHtml(caseData, { name })]
    : which === "complaint" ? ["brief", "Special education complaint outline", S.complaintOutlineHtml(caseData)] : [];
  if (!title) return { error: "Document is eval, records, meeting, disagree or complaint." };
  createDraft(kind, title, `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.5; padding: 20px;">${html}</div>`);
  saveCaseState();
  return { title };
};

window.renderSpecialEducation = function renderSpecialEducation(wrap) {
  const S = SpecialEducation, e = spedEsc, t = S.read(caseData), d = S.dates(caseData);
  const inp = (k, label, type = "text") => `<label>${label} <input${type === "date" ? ' type="date"' : ""} class="field-input" data-sped="${k}" value="${e(t[k] || "")}"${type === "num" ? ' inputmode="numeric"' : ""}></label>`;
  const sel = (k, label, opts) => `<label>${label} <select class="field-input" data-sped="${k}"><option value="">—</option>${Object.entries(opts).map(([v, l]) => `<option value="${v}"${t[k] === v ? " selected" : ""}>${e(typeof l === "string" ? l : l.name)}</option>`).join("")}</select></label>`;
  const due = [d.evalBy && `evaluation due <strong>${e(d.evalBy)}</strong>`, d.recordsBy && `records due ${e(d.recordsBy)}`, d.annualReviewBy && `annual review ${e(d.annualReviewBy)}`, d.reevalBy && `reevaluation ${e(d.reevalBy)}`].filter(Boolean);
  wrap.innerHTML = `
    <p class="field-hint">Put every request in writing and date it; the school's deadlines run from your written requests and your signed consent.</p>
    <div class="sped-grid">
      ${inp("child", "Child")}${inp("grade", "Grade")}${inp("school", "School")}${inp("district", "District")}
      ${sel("state", "State", S.STATES)}${sel("plan", "Plan now", S.PLANS)}
      ${inp("evalRequestedOn", "Asked for evaluation", "date")}${inp("consentOn", "Signed consent", "date")}${inp("evalDays", "State's evaluation days", "num")}
      ${inp("recordsAskedOn", "Asked for records", "date")}${inp("meetingAskedOn", "Asked for a meeting", "date")}${inp("lastIepOn", "Last IEP / 504 meeting", "date")}
      ${inp("lastEvalOn", "Last evaluation", "date")}${inp("decisionOn", "School's decision", "date")}${inp("disagreedOn", "Disagreed in writing", "date")}</div>
    <label class="sped-wide">Concerns <textarea class="field-input" data-sped="concerns" rows="2">${e(t.concerns)}</textarea></label>
    ${due.length ? `<p class="sped-total">${due.join(" · ")}</p>` : ""}
    <h4>Log</h4>
    <ul class="sped-log">${t.log.map(x => `<li><span><strong>${e(x.date)}</strong> · ${e(S.LOG_KINDS[x.kind])}: ${e(x.note)}</span><button type="button" class="btn btn-sm" data-sped-remove="${e(x.id)}" aria-label="Remove log entry from ${e(x.date)}">Remove</button></li>`).join("") || '<li class="field-hint">No entries yet.</li>'}</ul>
    <div class="sped-add">
      <input type="date" class="field-input" data-new="date" aria-label="Date">
      <select class="field-input" data-new="kind" aria-label="Kind">${Object.entries(S.LOG_KINDS).map(([k, l]) => `<option value="${k}">${e(l)}</option>`).join("")}</select>
      <input class="field-input" data-new="note" placeholder="Who was there, what was said or promised" aria-label="What happened">
      <button type="button" class="btn" data-sped-add>Add to log</button></div>
    <div class="sped-actions">
      <button type="button" class="btn btn-primary" data-sped-doc="eval">Draft: ask for an evaluation</button>
      <button type="button" class="btn" data-sped-doc="records">Draft: ask for records</button>
      <button type="button" class="btn" data-sped-doc="meeting">Draft: ask for a meeting</button>
      <button type="button" class="btn" data-sped-doc="disagree">Draft: disagree with a decision</button>
      <button type="button" class="btn" data-sped-doc="complaint">Draft: complaint outline</button>
    </div>
    <div class="sped-warn">${S.warnings(caseData).map(w => `<p>${e(w)}</p>`).join("")}</div>
    <p class="field-hint">Timelines differ by state; check your state's special education rules. Information, not legal advice.</p>`;
};

window.openSpecialEducation = async function openSpecialEducation() {
  const S = SpecialEducation, wrap = document.createElement("div");
  wrap.className = "special-education";
  const draw = () => renderSpecialEducation(wrap);
  const done = r => { if (r.error) { notify(r.error, "error"); return; } saveCaseState(); draw(); };
  draw();
  wrap.addEventListener("change", ev => { const x = ev.target; if (x.dataset.sped) done(S.set(caseData, { [x.dataset.sped]: x.value })); });
  wrap.addEventListener("click", ev => {
    const b = ev.target.closest("button"); if (!b) return;
    if (b.dataset.spedAdd !== undefined) { const f = {}; wrap.querySelectorAll("[data-new]").forEach(i => { f[i.dataset.new] = i.value; }); done(S.addLog(caseData, f)); }
    else if (b.dataset.spedRemove) done(S.removeLog(caseData, b.dataset.spedRemove));
    else if (b.dataset.spedDoc) { const r = draftSpecialEdDoc(b.dataset.spedDoc); r.error ? notify(r.error, "error") : notify(`Drafted "${r.title}".`, "success"); }
  });
  await openDialog({ title: "Special education", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
