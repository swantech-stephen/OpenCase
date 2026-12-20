// Questions for you (#545): the list of questions agents asked instead of guessing, answered in one sitting.
// An answer is saved on My statements, goes into later requests, and can continue the work in the chat.
// Logic in user-questions.js.
const uqEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** The toolbar count */
window.renderUserQuestionsBadge = function renderUserQuestionsBadge() {
  const btn = document.getElementById("userQuestionsBtn");
  if (!btn) return;
  const n = UserQuestions.counts(caseData).open;
  btn.hidden = n === 0 && !UserQuestions.list(caseData).length;
  const badge = btn.querySelector(".uq-count");
  if (badge) { badge.textContent = String(n); badge.hidden = n === 0; }
  btn.title = n ? `${n} question${n === 1 ? "" : "s"} only you can answer` : "Questions the AI asked you";
};

/** Asks the person (from an agent tool or a feature): see UserQuestions.ask */
window.askUser = function askUser(fields) {
  const r = UserQuestions.ask(caseData, fields || {});
  if (r.question && !r.merged) {
    saveCaseState();
    renderUserQuestionsBadge();
    syncQuestionsToPhone();
  }
  return r;
};

window.answerUserQuestion = function answerUserQuestion(id, text, { resume = true, via = "" } = {}) {
  const r = UserQuestions.answer(caseData, id, text);
  if (r.error) return r;
  const q = r.question;
  if (window.Testimony) Testimony.record(caseData, UserQuestions.statementOf(q), { source: "typed", force: true, ref: `Answer to ${q.id}${via === "phone" ? " (on the phone)" : ""}` });
  saveCaseState();
  renderUserQuestionsBadge();
  syncQuestionsToPhone();
  if (resume && q.resume && q.resume.prompt && typeof sendQuickChatMessage === "function") {
    sendQuickChatMessage(`You asked me: "${q.text}" I answered: "${q.answer}". ${q.resume.prompt}`);
  }
  return r;
};

window.dismissUserQuestion = function dismissUserQuestion(id) {
  const r = UserQuestions.dismiss(caseData, id);
  if (!r.error) { saveCaseState(); renderUserQuestionsBadge(); syncQuestionsToPhone(); }
  return r;
};

/** The open questions as the Answers phone app gets them (#1234) */
window.questionsForPhone = function questionsForPhone() {
  const i = caseData.caseInfo || {};
  return { caseTitle: i.caseName || [i.plaintiff, i.defendant].filter(Boolean).join(" v. "), questions: UserQuestions.open(caseData).map(q => ({ id: q.id, text: q.text, about: q.about, choices: q.choices })) };
};

/**
 * Sends the open questions to the phones that have Answers, if they changed. apps is /api/companion/apps's reply
 * when the caller has it; otherwise it's fetched. Quiet: a phone app is a convenience, never in the way.
 */
window.syncQuestionsToPhone = async function syncQuestionsToPhone(apps) {
  if (window.IS_DEMO) return { sent: false };
  try {
    const state = apps || await (await fetch("/api/companion/apps")).json();
    const want = CompanionApps.cleanConfig("answers", questionsForPhone());
    const links = ((state && state.links) || []).filter(l => l.app === "answers");
    if (!links.length || links.every(l => JSON.stringify(l.config || {}) === JSON.stringify(want))) return { sent: false };
    const r = await fetch("/api/companion/config/answers", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(want) });
    return { sent: r.ok };
  } catch { return { sent: false }; }
};

window.openUserQuestions = function openUserQuestions() {
  const wrap = document.createElement("div");
  wrap.className = "uq";
  const draw = () => {
    const open = UserQuestions.open(caseData), done = UserQuestions.answered(caseData);
    wrap.innerHTML = `<p class="field-hint">When the record doesn't say something only you know, the AI asks here instead of guessing. Your answers are saved on My statements and used from now on, so you won't be asked again.</p>
      ${open.length ? `<ol class="uq-list">${open.map(q => `<li class="uq-q" data-q="${q.id}">
        <p class="uq-text"><strong>${uqEsc(q.text)}</strong>${q.about ? `<br><span class="field-hint">About: ${uqEsc(q.about)}</span>` : ""}${q.asks > 1 ? ` <span class="uq-asks">asked ${q.asks} times</span>` : ""}</p>
        ${q.choices.length ? `<div class="uq-choices">${q.choices.map((c, i) => `<button type="button" class="btn" data-choice="${i}">${uqEsc(c)}</button>`).join("")}</div>` : ""}
        <div class="uq-answer"><textarea class="field-input" rows="2" aria-label="Your answer" placeholder="Your answer, in your own words"></textarea>
          <button type="button" class="btn btn-primary" data-act="answer">Answer</button>
          <button type="button" class="btn" data-act="dismiss" title="The AI won't be told anything">Skip</button></div>
        ${q.resume ? `<p class="field-hint">Answering continues the work in the chat.</p>` : ""}
      </li>`).join("")}</ol>` : `<p class="uq-none">No questions waiting.</p>`}
      ${done.length ? `<details class="uq-done"><summary>Answered (${done.length})</summary><ul>${done.slice().reverse().map(q => `<li><strong>${uqEsc(q.text)}</strong><br>${uqEsc(q.answer)}</li>`).join("")}</ul></details>` : ""}`;
    wrap.querySelectorAll(".uq-q").forEach(li => {
      const id = li.dataset.q, ta = li.querySelector("textarea");
      li.querySelectorAll("[data-choice]").forEach(b => b.addEventListener("click", () => { ta.value = b.textContent; ta.focus(); }));
      li.querySelector('[data-act="answer"]').addEventListener("click", () => {
        const r = answerUserQuestion(id, ta.value);
        if (r.error) return notify(r.error, "warning");
        draw();
      });
      li.querySelector('[data-act="dismiss"]').addEventListener("click", () => { dismissUserQuestion(id); draw(); });
    });
  };
  draw();
  openDialog({ title: "Questions for you", content: wrap, actions: [{ label: "Close", value: "cancel" }] });
};
