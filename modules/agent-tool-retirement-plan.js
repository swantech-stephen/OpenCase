// Agent tool for retirement plan claims, the same as Retirement plan claim in the menu (#1034)
(function () {
  AgentTools.register({
    name: "retirement_plan",
    description: "A 401k, 401(k), 403(b) or pension plan problem: retirement money taken out of my paycheck for the 401k but never deposited or never showed up in my account, a missing employer match, a pension figured wrong or denied, plan documents not sent, and the ERISA claim and appeal. " +
      "Records the plan, pay periods, claim, decision and appeal and drafts a plan documents request, a benefit claim or an appeal.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ employer, plan, kind: 401k|pension|other, administrator, requestedOn, received, claimOn, claimFor, decision: none|approved|partial|denied, decidedOn, citesTerms, appealDays, appealOn }" },
      add_period: { type: "object", description: "{ period: YYYY-MM, withheld, deposited, match, matchPaid (dollars) }" },
      update_period: { type: "object", description: "{ id: P1, ...any add_period field }" },
      remove_period: { type: "string", description: "A pay period id like P1" },
      draft: { type: "string", enum: ["documents", "claim", "appeal"] } } },
    edits: true,
    guide: "retirement_plan tracks 401(k) deposits and a pension or 401(k) claim and appeal, and drafts a plan documents request, a claim or an appeal.",
    run: async (args, ctx) => {
      const R = RetirementPlan, steps = [];
      if (["set", "add_period", "update_period", "remove_period", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = R.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the plan"); }
      if (args.add_period) { const r = R.addPeriod(caseData, args.add_period); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_period) { const { id, ...f } = args.update_period; const r = R.updatePeriod(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (args.remove_period) { const r = R.removePeriod(caseData, args.remove_period); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove_period}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftRetirementPlanDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: R.read(caseData), analysis: R.analysis(caseData), warnings: R.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
