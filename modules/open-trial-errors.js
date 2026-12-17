// Function Module: Gather the trial errors (#741). Trial → Trial errors for a new trial or appeal: every candidate error
// from the trial tools with whether it looks preserved; pick the ones to raise, say why each mattered, and send them to
// a motion for new trial or copy the list for the appeal.
window.teEsc = function teEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.teOpts = function teOpts() { return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US") }; };
window.teJudgmentOn = function teJudgmentOn() { return (caseData.matterOfLaw && caseData.matterOfLaw.judgmentOn) || (caseData.judgment && caseData.judgment.enteredOn) || ""; };

window.renderTrialErrors = function renderTrialErrors(wrap) {
  const T = TrialErrors, e = teEsc, o = teOpts(), rows = T.list(caseData, o), c = T.counts(caseData, o);
  wrap.innerHTML = `
    <p class="field-hint">Errors from the trial tools, in one list. Pick the ones to raise, say why each changed the outcome, and send them to a motion for new trial or copy them for the appeal.</p>
    <p class="te-sum">${c.total} found · ${c.preserved} look preserved · ${c.picked} picked</p>
    ${rows.map(r => `<div class="te-row te-${e(r.preservation)}" data-te="${e(r.ref)}">
      <label class="te-pick"><input type="checkbox" data-te-f="picked"${r.picked ? " checked" : ""}><span><strong>${e(r.title)}</strong><span class="field-hint">${e(T.SOURCES[r.source])}${r.day ? ` · ${e(r.day)}` : ""}</span></span></label>
      <span class="te-chip">${e(T.PRESERVATION[r.preservation])}</span>
      ${r.note ? `<p class="field-hint te-note">${e(r.note)}</p>` : ""}
      ${r.picked ? `<div class="te-fields"><label>Why it changed the outcome <input class="field-input" data-te-f="why" value="${e(r.why)}" placeholder="e.g. the hearsay was the only evidence of notice"></label><label>Record cite <input class="field-input" data-te-f="cite" value="${e(r.cite)}" placeholder="e.g. Trial Tr. 2:45"></label></div>` : ""}
    </div>`).join("")}
    <div class="te-warn">${T.warnings(caseData, o).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="te-actions"><button type="button" class="btn btn-primary" data-te-send${c.picked ? "" : " disabled"}>Send picked to a motion for new trial</button><button type="button" class="btn btn-small" data-te-copy>Copy the list for the appeal</button></div>`;
};

window.openTrialErrors = async function openTrialErrors() {
  const wrap = document.createElement("div");
  wrap.className = "trial-errors";
  const draw = () => renderTrialErrors(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, row = t.closest("[data-te]");
    if (!row || !t.dataset.teF) return;
    TrialErrors.set(caseData, row.dataset.te, { [t.dataset.teF]: t.type === "checkbox" ? t.checked : t.value });
    saveCaseState();
    draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-te-send")) {
      const r = TrialErrors.sendToNewTrial(caseData, { judgmentOn: teJudgmentOn(), opts: teOpts() });
      if (r.error) return notify(r.error, "error");
      saveCaseState();
      notify(r.added ? `Added ${r.added} ground${r.added === 1 ? "" : "s"} to the motion for new trial.` : "Those grounds are already in the motion for new trial.", "success");
      wrap.closest("dialog")?.close();
      openReconsideration();
    } else if (btn.hasAttribute("data-te-copy")) navigator.clipboard?.writeText(TrialErrors.appealText(caseData, teOpts())).then(() => notify("Copied the list.", "success"), () => {});
  });
  await openDialog({ title: "Trial errors for a new trial or appeal", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
