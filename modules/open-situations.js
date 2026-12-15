// Step-by-step help: the window that walks through a situation (situations.js), one step at a time, with the button
// that does each step and an "Ask the chat" button that hands the step to the chat agent.

/** Hands a step to the chat: opens the chat (in Agent mode, so it can act) and sends the step's request */
window.askChatAboutStep = function askChatAboutStep(situationId, stepId) {
  const w = Situations.walk(situationId, caseData);
  const step = w && w.steps.find(s => s.id === stepId);
  if (!step) return;
  document.querySelectorAll("dialog.app-dialog[open]").forEach(d => { if (d.querySelector(".situation")) d.close(); });
  if (typeof openChatWidget === "function") openChatWidget();
  if (typeof setChatMode === "function") setChatMode("agent");
  sendQuickChatMessage(`${step.ask}\n\n(Step-by-step help: "${w.title}", step "${step.title}". Explain in plain words, one thing at a time; this is general information, not legal advice.)`);
};

window.openSituation = function openSituation(id) {
  const w = Situations.walk(id, caseData);
  if (!w) return;
  const now = Situations.current(w);
  const content = document.createElement("div");
  content.className = "pro-se-checklist situation";
  content.innerHTML = `
    <p class="situation-about">${ProSeGuide.annotate(w.about)}</p>
    <ol class="situation-steps">${w.steps.map(s => `
      <li class="situation-step${s.done === true ? " is-done" : ""}${now && now.id === s.id ? " is-current" : ""}" data-situation-step="${esc(s.id)}">
        <div class="situation-head">
          <span class="situation-mark" aria-label="${s.done === true ? "Done" : s.done === false ? "Not done yet" : "Check yourself"}">${s.done === true ? "✓" : s.done === false ? "○" : "•"}</span>
          <strong>${esc(s.title)}</strong>${now && now.id === s.id ? ` <span class="situation-next">Next</span>` : ""}
        </div>
        <p>${ProSeGuide.annotate(s.what)}</p>
        ${s.note ? `<p class="situation-note">${esc(s.note)}</p>` : ""}
        <div class="situation-actions">
          ${s.actions.map(a => guideActionHtml(a, "btn btn-small")).join("")}
          <button type="button" class="btn btn-small btn-ghost" data-ask-step="${esc(s.id)}">Ask the chat to help</button>
        </div>
      </li>`).join("")}</ol>
    <p class="next-steps-disclaimer">${esc(w.disclaimer)}</p>`;
  content.addEventListener("click", e => {
    const b = e.target.closest("[data-ask-step]");
    if (b) askChatAboutStep(id, b.dataset.askStep);
  });
  return openDialog({ title: w.title, content, actions: [{ label: "Close", value: null }] });
};

/** The list of situations, for the Case menu */
window.openStepByStep = function openStepByStep() {
  const content = document.createElement("div");
  content.className = "pro-se-checklist situation-list";
  content.innerHTML = `<ul>${Situations.list().map(s => `
    <li><button type="button" class="btn btn-small" data-open-situation="${esc(s.id)}">${esc(s.title)}</button><span>${esc(s.about)}</span></li>`).join("")}
    ${Object.keys(ProSeGuide.CHECKLISTS).map(id => `<li><button type="button" class="btn btn-small btn-ghost" data-guide-fn="openProSeChecklist" data-guide-arg="${id}">${esc(ProSeGuide.CHECKLISTS[id].title)}</button><span>Checklist</span></li>`).join("")}
    </ul><p class="next-steps-disclaimer">${esc(ProSeGuide.DISCLAIMER)}</p>`;
  content.addEventListener("click", e => {
    const b = e.target.closest("[data-open-situation]");
    if (!b) return;
    b.closest("dialog")?.close();
    openSituation(b.dataset.openSituation);
  });
  return openDialog({ title: "Step-by-step help", content, actions: [{ label: "Close", value: null }] });
};
