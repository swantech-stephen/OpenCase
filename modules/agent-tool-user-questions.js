// Agent tools for Questions for you (issue #545): ask_user queues what only the person knows instead of guessing,
// and the agent carries on with other work. The same question from another subagent is merged into the first.
// The person answers on Questions for you (open-user-questions.js); the answer goes on My statements and in Case
// memory, and the work named in continue_with picks up again.
(function () {
  const clip = (t, n) => { const s = String(t || ""); return s.length > n ? `${s.slice(0, n)}…` : s; };

  AgentTools.register({
    name: "ask_user",
    description: "Asks the user something only they know and the record doesn't say (whose handwriting, which phone number was theirs, when a meeting really happened, who a nickname is), instead of guessing. The question waits in their Questions for you list; you don't wait for it, so carry on with the rest of the work and leave that part undone. Give the item it is about, the possible answers you see, and what to do once they answer. If they already answered the same question, you get their answer back.",
    parameters: { type: "object", properties: {
      question: { type: "string", description: "One short, plain question, such as \"Whose handwriting is on Exhibit 4, Pg 2?\"" },
      about: { type: "string", description: "The item it is about, such as \"Exhibit 4, Pg 2\" or \"Fact 12\"" },
      why: { type: "string", description: "One line on why it matters" },
      choices: { type: "array", items: { type: "string" }, description: "The possible answers you see, up to 6" },
      continue_with: { type: "string", description: "What to do with the answer, such as \"finish the suggested response to RFA 7\"" } }, required: ["question"] },
    edits: false,
    guide: "ask_user: when a fact only the user knows isn't in the record or My statements, ask it with ask_user instead of guessing, then keep working on the rest.",
    run: async (args, ctx) => {
      const a = args || {};
      // Asked during a night-shift job: answering runs that job again
      const shiftJob = window.nightShiftUI && nightShiftUI.running && window.NightShift
        ? NightShift.state(caseData).jobs.find(j => j.status === "running") : null;
      const askedBy = (ctx && ctx.subagent && ctx.subagent.title) || (shiftJob ? `Night shift · ${(NightShift.JOBS[shiftJob.kind] || {}).label || shiftJob.kind}` : "Chat agent");
      const resume = shiftJob ? { nightShift: shiftJob.kind } : a.continue_with ? { task: a.continue_with } : null;
      const out = UserQuestions.ask(caseData, { question: a.question, about: a.about ? { kind: "", ref: a.about } : null, why: a.why, choices: a.choices, askedBy, resume });
      if (out.error) return ctx.fail(out.error);
      if (out.alreadyAnswered) {
        return { result: { ok: true, alreadyAnswered: true, question: out.question.question, answer: out.question.answer },
          step: { text: `Already answered: ${clip(out.question.question, 80)}` } };
      }
      saveCaseState();
      if (typeof renderUserQuestionsBadge === "function") renderUserQuestionsBadge();
      return { result: { ok: true, queued: true, merged: !!out.merged, waitingFor: "the user to answer on Questions for you; don't guess this, carry on with other work" },
        step: { text: `${out.merged ? "Same question already waiting" : "Asked you"}: ${clip(out.question.question, 100)}` } };
    }
  });
})();
