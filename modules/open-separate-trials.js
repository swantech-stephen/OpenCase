// Function Module: Separate trials (#753). Before trial → Split the trial into phases: pick how to split it, assign the
// claims and witnesses to each phase, give the reasons, and draft the motion.
window.stEsc = function stEsc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); };
window.stOpts = function stOpts() { const ctx = getDocumentContext(); return { law: String((caseData.caseInfo && caseData.caseInfo.jurisdiction) || "US"), party: ctx.activeRole || "Plaintiff" }; };

window.draftSeparateTrials = function draftSeparateTrials() {
  if (!SeparateTrials.state(caseData).phases.length) return { error: "Pick how to split the trial first." };
  const ctx = getDocumentContext(), chrome = courtDocumentChrome(), title = "Motion for Separate Trials", heading = title.toUpperCase();
  const wrap = b => `<div style="font-family: 'Times New Roman', Times, serif; font-size: 12pt; color: #000; line-height: 2; padding: 20px;">${b}</div>`;
  const draft = createDraft("motion", title, wrap(`${chrome.courtHeader(ctx)}${chrome.caption(ctx, heading)}${chrome.titleBlock(heading)}${SeparateTrials.motionHtml(caseData, stOpts())}${chrome.signatureBlock(ctx)}${chrome.certificateOfService(ctx, heading)}`));
  saveCaseState();
  return { title, id: draft && draft.id };
};

window.renderSeparateTrials = function renderSeparateTrials(wrap) {
  const S = SeparateTrials, e = stEsc, o = stOpts(), st = S.state(caseData);
  const counts = (caseData.counts || []).filter(x => x && x.id), people = (caseData.people || []).filter(p => p && p.id && !p.proposed && /witness|expert|party/i.test(p.role || ""));
  const box = (ph, kind, id, label) => `<label class="st-box"><input type="checkbox" data-st-toggle="${kind}" value="${e(id)}"${ph[kind].includes(id) ? " checked" : ""}> ${e(label)}</label>`;
  wrap.innerHTML = `
    <p class="field-hint">Ask the court to try some issues or claims separately, for example liability before damages, so evidence for one part doesn't unfairly sway the other (${e(S.rule(o.law))}).</p>
    <label class="st-preset">How to split it <select class="field-input" data-st-preset><option value="">Pick one</option>${Object.entries(S.PRESETS).map(([k, v]) => `<option value="${e(k)}"${k === st.preset ? " selected" : ""}>${e(v.label)}</option>`).join("")}</select></label>
    ${st.phases.map(ph => `<fieldset class="st-phase" data-st="${e(ph.id)}"><legend><input class="field-input" data-st-f="name" value="${e(ph.name)}" aria-label="Phase name"></legend>
      <label>Issues <textarea class="field-input" rows="2" data-st-f="issues">${e(ph.issues)}</textarea></label>
      ${counts.length ? `<div class="st-group"><span class="field-hint">Claims</span>${counts.map(x => box(ph, "counts", x.id, x.title || x.id)).join("")}</div>` : ""}
      ${people.length ? `<div class="st-group"><span class="field-hint">Witnesses</span>${people.map(p => box(ph, "witnesses", p.id, p.name)).join("")}</div>` : `<p class="field-hint">Add witnesses under People to assign them to phases.</p>`}
    </fieldset>`).join("")}
    ${st.phases.length ? `<fieldset class="st-reasons"><legend>Why split it</legend>${Object.entries(S.REASONS).map(([k, v]) => `<label>${e(v)} <textarea class="field-input" rows="2" data-st-reason="${e(k)}">${e(st.reasons[k])}</textarea></label>`).join("")}</fieldset>` : ""}
    <div class="st-warn">${S.warnings(caseData, o).map(t => `<p>${e(t)}</p>`).join("")}</div>
    <div class="st-actions">
      <button type="button" class="btn btn-primary" data-st-draft${st.phases.length ? "" : " disabled"}>Draft the motion</button>
      <button type="button" class="btn btn-small" data-st-copy${st.phases.length ? "" : " disabled"}>Copy the phase plan</button>
    </div>`;
};

window.openSeparateTrials = async function openSeparateTrials() {
  const wrap = document.createElement("div");
  wrap.className = "separate-trials";
  const draw = () => renderSeparateTrials(wrap);
  draw();
  wrap.addEventListener("change", ev => {
    const t = ev.target, ph = t.closest("[data-st]");
    if (t.hasAttribute("data-st-preset")) {
      if (!t.value) return;
      const r = SeparateTrials.usePreset(caseData, t.value);
      if (r.error) return notify(r.error, "error");
    } else if (t.dataset.stReason) SeparateTrials.set(caseData, { reasons: { [t.dataset.stReason]: t.value } });
    else if (ph && t.dataset.stToggle) SeparateTrials.toggle(caseData, ph.dataset.st, t.dataset.stToggle, t.value, t.checked);
    else if (ph && t.dataset.stF) SeparateTrials.setPhase(caseData, ph.dataset.st, { [t.dataset.stF]: t.value });
    else return;
    saveCaseState(); draw();
  });
  wrap.addEventListener("click", ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.hasAttribute("data-st-draft")) { const r = draftSeparateTrials(); if (r.error) return notify(r.error, "error"); notify(`Drafted "${r.title}".`, "success"); }
    else if (btn.hasAttribute("data-st-copy")) navigator.clipboard?.writeText(SeparateTrials.planText(caseData)).then(() => notify("Copied the plan.", "success"), () => {});
  });
  await openDialog({ title: "Split the trial into phases", content: wrap, actions: [{ label: "Close", value: "close" }] });
  renderAll?.();
};
