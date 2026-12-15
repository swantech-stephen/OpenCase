// Agent tool: practice_deposition (issue #347). The person answers in the window; the agent can open it, list
// sessions, and review one, using the same functions as the buttons.
AgentTools.register({
  name: "practice_deposition",
  description: "Deposition practice: the AI asks questions as a lawyer and the person answers in the Deposition practice window. 'open' opens it for a person; 'list' lists past practice sessions; 'review' reviews a session's answers (conflicts with the record, volunteering, guesses, non-answers). Practice sessions are never real testimony.",
  parameters: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["open", "list", "review"] },
      person: { type: "string", description: "Name in People (for open)" },
      session: { type: "string", description: "Session id (for review); defaults to the latest" }
    },
    required: ["action"]
  },
  edits: false,
  subagents: false,
  guide: "practice_deposition opens deposition practice for a person, lists past sessions, or reviews one.",
  run: async (args, ctx) => {
    const all = DepoPractice.list(caseData);
    if (args.action === "list") return { result: { sessions: all.map(s => ({ id: s.id, person: s.personName, started: s.started, questions: s.turns.length, reviewed: !!s.review })) }, step: `Listed ${all.length} practice session${all.length === 1 ? "" : "s"}` };
    if (args.action === "open") {
      const p = args.person ? DepoPractice.personOf(caseData, args.person) : null;
      if (args.person && !p) return ctx.fail(`${args.person} isn't in People.`);
      openDepoPractice(p && p.id);
      return { result: { opened: true }, step: `Opened deposition practice${p ? ` for ${p.name}` : ""}` };
    }
    const s = args.session ? DepoPractice.find(caseData, args.session) : all[all.length - 1];
    if (!s) return ctx.fail("No practice session to review.");
    const review = await depoReview(s.id, { outside: ctx.inPool });
    return { result: { person: s.personName, ...review }, step: `Reviewed the practice deposition of ${s.personName}` };
  }
});
