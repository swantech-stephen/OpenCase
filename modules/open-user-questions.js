// Function Module: Questions for you (issue #545). Agents and subagents ask here instead of guessing what only
// the person knows; the toolbar's Questions button shows how many are waiting. Each answer is saved word for word
// on My statements (with its question) and as a Case memory note, and the work that was waiting on it picks up
// again: the chat agent gets the task back, or a night-shift job runs again. Logic is in user-questions.js; the
// agent tool is agent-tool-user-questions.js.

const uqEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uqDay = at => (at ? new Date(at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "");

var userQuestionsUI = { box: null, resume: true };

window.renderUserQuestionsBadge = function renderUserQuestionsBadge() {
  const btn = document.getElementById("questionsBtn");
  if (!btn || !window.UserQuestions) return;
  const n = UserQuestions.counts(caseData).open;
  btn.hidden = n === 0;
  const badge = btn.querySelector(".uq-badge");
  if (badge) badge.textContent = String(n);
};

/**
 * Pick the work back up after an answer: a night-shift job runs again (if no shift is running), and tasks go to
 * the chat agent as one message (if it isn't busy). Returns what it started, and what is still waiting.
 */
window.resumeUserQuestionWork = function resumeUserQuestionWork(q) {
  const out = { nightShift: [], chat: false, waiting: [] };
  const resume = (q && q.resume) || [];
  const jobs = resume.filter(r => r.nightShift && NightShift.JOBS[r.nightShift]).map(r => r.nightShift);
  if (jobs.length) {
    const started = NightShift.start(caseData, jobs);
    if (started.error) out.waiting.push(...jobs.map(j => NightShift.JOBS[j].label));
    else { out.nightShift = jobs; if (typeof runNightShift === "function") runNightShift(); }
  }
  const tasks = resume.filter(r => r.task).map(r => r.task);
  if (tasks.length) {
    if (window.caseChatRun || !document.getElementById("chatInput")) out.waiting.push(...tasks);
    else {
      if (typeof openChatWidget === "function") openChatWidget();
      sendQuickChatMessage(UserQuestions.resumePrompt(q, tasks.join(" Also: ")));
      out.chat = true;
    }
  }
  if (out.waiting.length) q.resumeWaiting = true; else delete q.resumeWaiting;
  return out;
};

/** Answer one question: save it on My statements and in Case memory, then pick the work back up */
window.answerUserQuestion = function answerUserQuestion(id, text, { resume = true } = {}) {
  const out = UserQuestions.answer(caseData, id, text);
  if (out.error) return out;
  Testimony.record(caseData, out.statement.text, { source: "questions", force: true, question: out.statement.question, ref: out.statement.ref, at: out.statement.at });
  Testimony.addNote(caseData, out.note, { by: "person", source: "Questions for you" });
  const resumed = resume && out.resume.length ? resumeUserQuestionWork(out.question) : null;
  saveCaseState();
  renderUserQuestionsBadge();
  if (typeof renderTestimonyPanel === "function") renderTestimonyPanel();
  return { ok: true, question: out.question, resumed };
};

window.dismissUserQuestion = function dismissUserQuestion(id) {
  const out = UserQuestions.dismiss(caseData, id);
  if (out.error) return out;
  saveCaseState();
  renderUserQuestionsBadge();
  return { ok: true };
};

window.renderUserQuestions = function renderUserQuestions() {
  const wrap = userQuestionsUI.box;
  if (!wrap || !wrap.isConnected) return;
  const waiting = UserQuestions.open(caseData).slice().reverse();
  const done = UserQuestions.answered(caseData).slice().reverse();
  wrap.innerHTML = `
    <p class="field-hint">When the record doesn't say something only you know, the AI asks here instead of guessing, and works on other things meanwhile. Each answer goes on My statements and in Case memory, so you're never asked twice.</p>
    ${waiting.length ? `<label class="uq-resume"><input type="checkbox" data-uq-resume${userQuestionsUI.resume ? " checked" : ""}> Pick the work back up after I answer</label>` : `<p class="uq-empty">No questions waiting.</p>`}
    <ol class="uq-list">${waiting.map(q => `
      <li class="uq-item" data-id="${uqEsc(q.id)}">
        <p class="uq-question">${uqEsc(q.question)}</p>
        <p class="uq-meta">${q.about ? `About <strong>${uqEsc(q.about.label)}</strong> · ` : ""}${uqDay(q.at)}${q.asks > 1 ? ` · asked ${q.asks} times` : ""}${q.askedBy && q.askedBy.length ? ` · by ${uqEsc(q.askedBy.join(", "))}` : ""}</p>
        ${q.why ? `<p class="uq-why">${uqEsc(q.why)}</p>` : ""}
        ${q.choices && q.choices.length ? `<div class="uq-choices" role="group" aria-label="Possible answers">${q.choices.map(c => `<button type="button" class="btn btn-sm uq-choice">${uqEsc(c)}</button>`).join("")}</div>` : ""}
        <textarea class="field-input uq-text" rows="2" aria-label="Your answer" placeholder="Your answer, in your words"></textarea>
        <div class="uq-actions">
          <button type="button" class="btn btn-sm btn-primary uq-answer">Answer</button>
          <button type="button" class="btn btn-sm uq-dismiss" title="Remove it without answering">I don't know</button>
        </div>
        <p class="uq-error" role="alert" hidden></p>
      </li>`).join("")}</ol>
    ${done.length ? `<details class="uq-done"><summary>Answered (${done.length})</summary><ol class="uq-list">${done.map(q => `
      <li class="uq-item uq-answered" data-id="${uqEsc(q.id)}">
        <p class="uq-question">${uqEsc(q.question)}</p>
        <p class="uq-answer-text">${uqEsc(q.answer)}</p>
        <div class="uq-actions">
          ${q.resumeWaiting ? `<button type="button" class="btn btn-sm btn-primary uq-continue">Continue the work</button>` : ""}
          <button type="button" class="btn btn-sm uq-reopen">Change answer</button>
        </div>
      </li>`).join("")}</ol></details>` : ""}`;

  const item = el => el.closest(".uq-item");
  wrap.querySelector("[data-uq-resume]")?.addEventListener("change", e => { userQuestionsUI.resume = e.target.checked; });
  wrap.querySelectorAll(".uq-choice").forEach(b => b.addEventListener("click", () => {
    const ta = item(b).querySelector(".uq-text");
    ta.value = b.textContent;
    ta.focus();
  }));
  const submit = li => {
    const out = answerUserQuestion(li.dataset.id, li.querySelector(".uq-text").value, { resume: userQuestionsUI.resume });
    if (out.error) { const err = li.querySelector(".uq-error"); err.textContent = out.error; err.hidden = false; return; }
    const r = out.resumed;
    notify(r && r.waiting.length ? "Saved. The work that was waiting can continue once the chat is free: Answered → Continue the work." :
      r && (r.chat || r.nightShift.length) ? "Saved, and the work picked up again." : "Saved to My statements and Case memory.", "success");
    renderUserQuestions();
  };
  wrap.querySelectorAll(".uq-answer").forEach(b => b.addEventListener("click", () => submit(item(b))));
  wrap.querySelectorAll(".uq-text").forEach(t => t.addEventListener("keydown", e => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(item(t)); }
  }));
  wrap.querySelectorAll(".uq-dismiss").forEach(b => b.addEventListener("click", () => { dismissUserQuestion(item(b).dataset.id); renderUserQuestions(); }));
  wrap.querySelectorAll(".uq-reopen").forEach(b => b.addEventListener("click", () => {
    UserQuestions.reopen(caseData, item(b).dataset.id);
    saveCaseState(); renderUserQuestionsBadge(); renderUserQuestions();
  }));
  wrap.querySelectorAll(".uq-continue").forEach(b => b.addEventListener("click", () => {
    const q = UserQuestions.get(caseData, item(b).dataset.id);
    const r = resumeUserQuestionWork(q);
    saveCaseState();
    notify(r.waiting.length ? "The chat or night shift is still busy; try again when it finishes." : "Picked the work back up.", r.waiting.length ? "info" : "success");
    renderUserQuestions();
  }));
};

window.openUserQuestions = async function openUserQuestions() {
  const wrap = document.createElement("div");
  wrap.className = "user-questions";
  userQuestionsUI.box = wrap;
  const shown = openDialog({ title: "Questions for you", content: wrap, actions: [{ label: "Close", value: "close", variant: "primary" }] });
  renderUserQuestions();
  await shown;
  userQuestionsUI.box = null;
};
