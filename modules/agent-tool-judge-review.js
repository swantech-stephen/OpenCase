// Agent tool for Read it as the judge (#630): the same review as the draft's button.
(function () {
  AgentTools.register({
    name: "review_as_judge",
    description: "Reads a draft motion or brief the way a skeptical judge would (no rule cited, facts with no record cite, unclear request for relief, arguments left unanswered) and lists what the other side will likely argue back, with the chronology fact that answers each. Subagents read the draft in parts. Saved on the draft; the draft itself isn't changed.",
    parameters: { type: "object", properties: { draft: { type: "string", description: "The draft's title (or part of it); the newest draft when left out." } } },
    edits: true,
    guide: "review_as_judge gives a skeptical judge's read of a draft and the other side's likely arguments, by paragraph.",
    run: async (args, ctx) => {
      const draft = jrFindDraft(args.draft);
      if (!draft) return ctx.fail(`No draft called ${args.draft || "anything"}.`);
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const out = await reviewAsJudge(draft.id, { outside: ctx.inPool });
      if (out.error) return ctx.fail(out.error);
      const r = out.review;
      return {
        result: { draft: draft.title, usedAI: out.usedAI,
          issues: r.issues.map(i => ({ paragraph: i.paragraph || "whole draft", kind: JudgeReview.KINDS[i.kind], problem: i.problem, fix: i.fix })),
          theirArguments: r.opposition.map(a => ({ argument: a.argument, strength: a.strength, answer: a.answer || "nothing in the chronology answers this yet", fact: a.fact })) },
        step: { text: `Read ${draft.title} as the judge: ${r.issues.length} point${r.issues.length === 1 ? "" : "s"}, ${r.opposition.length} likely argument${r.opposition.length === 1 ? "" : "s"} back` }
      };
    }
  });
})();
