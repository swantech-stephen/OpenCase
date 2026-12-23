// Function Module: Next steps (issue #221) — the guided path for people representing themselves: what to do next,
// checklists for common situations, where to get help, and plain-language explanations on each section's heading.
const NEXT_STEPS_HIDDEN_KEY = "opencase.nextSteps.hidden";
var nextStepsShowAll = false;   // "Show all" in the panel; back to the first six on reload

window.toggleNextStepsAll = function toggleNextStepsAll() {
  nextStepsShowAll = !nextStepsShowAll;
  renderNextSteps();
};

window.nextStepsHidden = function nextStepsHidden() {
  try { return localStorage.getItem(NEXT_STEPS_HIDDEN_KEY) === "1"; } catch { return false; }
};

window.toggleNextSteps = function toggleNextSteps() {
  try { localStorage.setItem(NEXT_STEPS_HIDDEN_KEY, nextStepsHidden() ? "0" : "1"); } catch {}
  renderNextSteps();
};

/** Runs a step's or checklist item's action: { fn, arg } names a global function */
window.runGuideAction = function runGuideAction(fn, arg) {
  const f = window[fn];
  if (typeof f !== "function") return;
  document.querySelectorAll("dialog.app-dialog[open]").forEach(d => { if (d.querySelector(".pro-se-checklist")) d.close(); });
  if (fn === "setWorkspaceTab") return f(arg, { focus: true, scroll: true });
  return arg === undefined ? f() : f(arg);
};

const guideActionHtml = window.guideActionHtml = (action, cls = "btn btn-small") => action
  ? `<button type="button" class="${cls}" data-guide-fn="${esc(action.fn)}"${action.arg !== undefined ? ` data-guide-arg="${esc(action.arg)}"` : ""}>${esc(action.label)}</button>`
  : "";

/** "Not now" on an offered playbook: off for that month or year, with undo */
window.putOffRecordsOffer = function putOffRecordsOffer(offer) {
  const probe = { recordsOffersOff: (caseData.recordsOffersOff || []).slice() };
  if (!RecordsOverview.putOff(probe, offer)) return false;
  checkpointCase("putting off a suggestion");
  RecordsOverview.putOff(caseData, offer);
  saveCaseState();
  renderNextSteps();
  return true;
};

window.renderNextSteps = function renderNextSteps() {
  const section = document.getElementById("nextStepsSection");
  const list = document.getElementById("nextStepsList");
  if (!section || !list) return;
  const self = (caseData.caseInfo || {}).filingParty === FILING_PARTY.SELF;
  section.classList.toggle("is-self", self);
  const hidden = nextStepsHidden();
  section.classList.toggle("is-hidden", hidden);
  const toggle = section.querySelector(".next-steps-toggle");
  if (toggle) { toggle.textContent = hidden ? "Show" : "Hide"; toggle.setAttribute("aria-expanded", String(!hidden)); }
  if (hidden) { list.innerHTML = ""; return; }

  // A records matter (#1379) has its own short list: what is due, what needs a look, what is missing
  if (!MatterType.isCourt(caseData)) {
    const recs = RecordsOverview.nextSteps(caseData, { farm: MatterType.of(caseData) === "farm" });
    list.innerHTML = `
      <p class="next-steps-stage"><strong>Keeping your records.</strong> What is due soon, what needs a look, and what is still missing.</p>
      <ol class="next-steps-list">${recs.map(s => `
        <li class="next-step${s.urgent ? " is-urgent" : ""}" data-step="${esc(s.id)}">
          <div class="next-step-text"><strong>${esc(s.title)}</strong><span>${esc(s.detail)}</span></div>
          <span class="next-step-buttons">${guideActionHtml(s.action)}${s.offer ? `<button type="button" class="btn btn-small btn-ghost" onclick="putOffRecordsOffer('${esc(s.offer)}')">${esc(tr("Not now"))}</button>` : ""}</span>
        </li>`).join("")}</ol>
      <p class="next-steps-disclaimer">${esc(RecordsOverview.DISCLAIMER)}</p>`;
    return;
  }

  const stage = ProSeGuide.stage(caseData);
  const all = ProSeGuide.nextSteps(caseData, { limit: 0, lang: typeof currentLanguage === "function" ? currentLanguage() : "en" });
  const steps = nextStepsShowAll ? all : all.slice(0, 6);
  list.innerHTML = `
    <p class="next-steps-stage"><strong>Where you are: ${esc(stage.label)}.</strong> ${ProSeGuide.annotate(stage.about)}</p>
    ${steps.length ? `<ol class="next-steps-list">${steps.map(s => `
      <li class="next-step${s.urgent ? " is-urgent" : ""}" data-step="${esc(s.id)}">
        <div class="next-step-text"><strong>${ProSeGuide.annotate(s.title)}</strong><span>${ProSeGuide.annotate(s.detail)}</span></div>
        ${guideActionHtml(s.action)}
      </li>`).join("")}</ol>
    ${all.length > 6 ? `<button type="button" class="btn btn-small btn-ghost next-steps-all" onclick="toggleNextStepsAll()">${nextStepsShowAll ? "Show fewer" : `Show all ${all.length}`}</button>` : ""}` : `<p class="notice-success">Nothing urgent right now. Keep adding facts and evidence as they come in.</p>`}
    <div class="next-steps-more">
      <span>Step by step:</span>
      ${Situations.list().map(s => `<button type="button" class="btn btn-small btn-ghost" data-guide-fn="openSituation" data-guide-arg="${esc(s.id)}">${esc(s.title)}</button>`).join("")}
      <span>Checklists:</span>
      ${Object.keys(ProSeGuide.CHECKLISTS).map(id => `<button type="button" class="btn btn-small btn-ghost" data-guide-fn="openProSeChecklist" data-guide-arg="${id}">${esc(ProSeGuide.CHECKLISTS[id].title)}</button>`).join("")}
      <button type="button" class="btn btn-small btn-ghost" data-guide-fn="openProSeHelp">Where to get help</button>
    </div>
    <p class="next-steps-disclaimer">${esc(ProSeGuide.DISCLAIMER)}</p>`;
};

window.openProSeChecklist = function openProSeChecklist(id) {
  const list = ProSeGuide.checklist(id, caseData);
  if (!list) return;
  const saved = (caseData.proSeChecks || {})[id] || {};
  const content = document.createElement("div");
  content.className = "pro-se-checklist";
  content.innerHTML = `
    <ul>${list.items.map((item, i) => `
      <li><label><input type="checkbox" data-i="${i}"${saved[i] ? " checked" : ""}> <span>${ProSeGuide.annotate(item.text)}</span></label>
      ${guideActionHtml(item.action, "btn btn-small btn-ghost")}</li>`).join("")}</ul>
    <p class="next-steps-disclaimer">${esc(ProSeGuide.DISCLAIMER)}</p>`;
  content.addEventListener("change", e => {
    const box = e.target.closest("input[data-i]");
    if (!box) return;
    caseData.proSeChecks = caseData.proSeChecks || {};
    caseData.proSeChecks[id] = { ...(caseData.proSeChecks[id] || {}), [box.dataset.i]: box.checked };
    saveCaseState();
  });
  return openDialog({ title: list.title, content, actions: [{ label: "Close", value: null }] });
};

window.openProSeHelp = function openProSeHelp() {
  const content = document.createElement("div");
  content.className = "pro-se-checklist";
  content.innerHTML = `
    <ul class="pro-se-help">${ProSeGuide.resources(caseData).map(r => `
      <li><strong>${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.title)}</a>` : esc(r.title)}</strong>
      <span>${ProSeGuide.annotate(r.about)}</span></li>`).join("")}</ul>
    <p class="next-steps-disclaimer">${esc(ProSeGuide.DISCLAIMER)}</p>`;
  return openDialog({ title: "Where to get help", content, actions: [{ label: "Close", value: null }] });
};

/** Adds a "?" to each workspace section heading that opens a short plain-language explainer */
window.addSectionHelp = function addSectionHelp() {
  Object.entries(ProSeGuide.SECTIONS).forEach(([id, text]) => {
    const h = document.getElementById(id);
    if (!h || h.querySelector(".section-help-btn")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "section-help-btn";
    btn.textContent = "?";
    btn.title = "What is this?";
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-label", `What is ${h.textContent.trim()}?`);
    const note = document.createElement("p");
    note.className = "section-help hidden";
    note.innerHTML = ProSeGuide.annotate(text);
    btn.addEventListener("click", e => {
      e.preventDefault(); e.stopPropagation();
      const open = note.classList.toggle("hidden") === false;
      btn.setAttribute("aria-expanded", String(open));
    });
    h.appendChild(btn);
    h.insertAdjacentElement("afterend", note);
  });
};

document.addEventListener("click", e => {
  const b = e.target.closest("[data-guide-fn]");
  if (!b) return;
  runGuideAction(b.dataset.guideFn, b.dataset.guideArg);
});
