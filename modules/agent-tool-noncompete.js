// Agent tool for a noncompete or nonsolicit agreement, the same as Noncompete or nonsolicit agreement in the menu (#990)
(function () {
  AgentTools.register({
    name: "noncompete",
    description: "A former employer says a noncompete, nonsolicitation or confidentiality agreement (restrictive covenant) blocks a new job, or sent a cease-and-desist letter. " +
      "Records the agreement's terms and exact clauses, the state, the job change and the letter, explains what state law usually looks at, and drafts a reply, a request for the signed agreements and questions for a lawyer.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ employer, state, kind: noncompete|nonsolicit|both|nda, signedOn, consideration: hire|later|nothing|severance|unsure, months, area, scope, salary (yearly dollars), endedOn, newEmployer, newRole, startsOn, letterOn, replyBy, repliedOn }" },
      add_clause: { type: "object", description: "{ section, text }: a clause copied word for word" },
      draft: { type: "string", enum: ["reply", "copy", "questions"] } } },
    edits: true,
    guide: "noncompete tracks a restrictive covenant dispute and drafts a reply, a request for the agreements and lawyer questions.",
    run: async (args, ctx) => {
      const N = Noncompete, steps = [];
      if (args.set || args.add_clause || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = N.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the agreement"); }
      if (args.add_clause) { const r = N.addClause(caseData, args.add_clause); if (r.error) return ctx.fail(r.error); steps.push(`Added clause ${r.item.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftNoncompeteDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: N.read(caseData), analysis: N.analysis(caseData), warnings: N.warnings(caseData), drafted, note: "Salary is in cents. State law varies and changes often. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
