// Agent tool for Questions for you (#545): ask the person instead of guessing, and keep working meanwhile
(function () {
  AgentTools.register({
    name: "ask_user",
    description: "Ask the user something only they know, when the case doesn't say: whose handwriting or phone number it is, when something happened, who was there, what a nickname means. Don't guess. The question waits on the user's Questions for you list and you carry on with other work; if they already answered it, the answer comes back now. Check read_my_statements first.",
    parameters: { type: "object", properties: {
      question: { type: "string", description: "One short question in plain words" },
      about: { type: "string", description: "What it's about, such as \"Exhibit 10, Pg 3\" or \"Fact 12\"" },
      choices: { type: "array", items: { type: "string" }, description: "Likely answers the user can pick from, if you see some" },
      continue_with: { type: "string", description: "What to do once they answer, such as \"Then fill in who sent the texts in Exhibit 10\"" } },
      required: ["question"] },
    edits: false,
    guide: "ask_user asks the user what only they know instead of guessing; keep working while it waits.",
    run: async (args, ctx) => {
      const by = ctx && ctx.subagent ? `Subagent: ${String(ctx.subagent.title || "").slice(0, 60)}` : "Chat";
      const r = askUser({ text: args.question, about: args.about, choices: args.choices, by, resume: args.continue_with ? { prompt: args.continue_with } : null });
      if (r.error) return ctx.fail(r.error);
      if (r.answered) return { result: { answered: true, question: r.answered.text, answer: r.answered.answer }, step: { text: `Already answered: ${r.answered.text}` } };
      return { result: { queued: true, id: r.question.id, merged: r.merged, note: "The user will answer later. Don't guess this: leave it open or mark it as needing their answer, and go on with other work." },
        step: { text: `Asked you: ${r.question.text}` } };
    }
  });
})();
