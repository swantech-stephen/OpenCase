// Trial brief (#533): the window that shows what the brief is built from and its gaps, takes the parts only the
// person can write, and drafts the brief. Logic in trial-brief.js.
const tbEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

window.setTrialBrief = function setTrialBrief(fields) {
  const r = TrialBrief.set(caseData, fields || {});
  saveCaseState();
  return r;
};

window.draftTrialBrief = function draftTrialBrief() {
  const ctx = getDocumentContext();
  const chrome = courtDocumentChrome();
  const title = "TRIAL BRIEF";
  createDraft("trial-brief", "Trial Brief",
    `<div data-template="trial-brief" style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 1.6; padding: 20px;">
      ${chrome.courtHeader(ctx)}${chrome.caption(ctx, title)}${chrome.titleBlock(title)}${TrialBrief.body(caseData, { filer: ctx.activeParty })}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, "Trial Brief")}</div>`);
  saveCaseState();
  return { draft: caseData.drafts[0], gaps: TrialBrief.gaps(caseData) };
};

window.openTrialBrief = function openTrialBrief() {
  const T = TrialBrief;
  const wrap = document.createElement("div");
  wrap.className = "tb";
  const list = (items, fn) => items.length ? `<ul>${items.map(fn).join("")}</ul>` : `<p class="field-hint">None yet.</p>`;
  const STATUS = { admitted: "Admitted", supported: "Proof connected", disputed: "Disputed", none: "No proof yet" };
  const draw = () => {
    const d = T.gather(caseData), g = T.gaps(caseData, d), s = T.state(caseData);
    wrap.innerHTML = `<p class="field-hint">${tbEsc(T.CHECK)} The draft cites only what's in the case; anything missing is left as a highlighted [slot].</p>
      ${g.length ? `<div class="tb-gaps"><h4>Before you file</h4><ul>${g.map(x => `<li class="tb-${x.level}">${tbEsc(x.text)}</li>`).join("")}</ul></div>` : `<p class="tb-ready">Nothing missing that the case can show.</p>`}
      <label class="tb-field">Theory of the case <span class="field-hint">a few sentences on what happened and why you should win</span>
        <textarea class="field-input" name="theory" rows="3">${tbEsc(s.theory)}</textarea></label>
      <label class="tb-field">Issues of law <span class="field-hint">legal questions the judge may need to decide, with the authority for each</span>
        <textarea class="field-input" name="issuesOfLaw" rows="3">${tbEsc(s.issuesOfLaw)}</textarea></label>
      <label class="tb-field">What you ask the court for <span class="field-hint">the conclusion</span>
        <textarea class="field-input" name="relief" rows="2">${tbEsc(s.relief)}</textarea></label>
      <details class="tb-built" open><summary>What the brief is built from</summary>
        <h4>Claims and proof</h4>${d.claims.length ? d.claims.map(c => `<p><strong>${tbEsc(c.label)}: ${tbEsc(c.title)}</strong></p>${list(c.elements, e => `<li><span class="tb-status tb-${e.status}">${STATUS[e.status] || e.status}</span> ${tbEsc(e.text)}</li>`)}`).join("") : `<p class="field-hint">No claims yet.</p>`}
        <h4>Witnesses</h4>${list(d.witnesses, w => `<li>${tbEsc(w)}</li>`)}
        <h4>Trial exhibits</h4>${list(d.exhibits, x => `<li>${tbEsc(x.label)}: ${tbEsc(x.description)}</li>`)}
        ${d.stipulations.length ? `<h4>Stipulated facts</h4>${list(d.stipulations, x => `<li>${tbEsc(x.text)}${x.signed ? "" : " <em>(proposed)</em>"}</li>`)}` : ""}
        ${d.limine.length ? `<h4>Motions in limine</h4>${list(d.limine, m => `<li>${tbEsc(m.what)}: ${tbEsc(m.ruling)}</li>`)}` : ""}
      </details>`;
    wrap.querySelectorAll("textarea").forEach(t => t.addEventListener("change", () => setTrialBrief({ [t.name]: t.value })));
  };
  draw();
  const save = () => wrap.querySelectorAll("textarea").forEach(t => setTrialBrief({ [t.name]: t.value }));
  openDialog({
    title: "Trial brief",
    content: wrap,
    actions: [
      { label: "Close", value: "cancel" },
      { label: "Open the case board", value: "board" },
      { label: "Draft the trial brief", value: "draft", variant: "primary" }
    ]
  }).then(v => {
    save();
    if (v === "board") openCaseBoard();
    if (v === "draft") { draftTrialBrief(); notify("Trial brief drafted. Fill any highlighted [slots] before filing.", "success"); }
  });
};
