// Agent tool for a mobile home park dispute, the same as Mobile home park in the menu (#999)
(function () {
  AgentTools.register({
    name: "mobile_home_park",
    description: "Owns a mobile or manufactured home and rents the lot in a park (trailer park): lot rent increases, new park rules or fees, utility billing, repairs the park won't make, eviction or park closure. " +
      "Records the lot lease, notices, utility bills and problems, and drafts an objection, a repair demand, a records request or a state complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ park, lot, manager, owner, state, leaseKind: fixed|monthly|none|unsure, leaseEnds, rent (monthly dollars), noticeDays }" },
      add_notice: { type: "object", description: "{ kind: rent|rule|fee|eviction|sale|other, receivedOn, effectiveOn, amount (new monthly rent or fee, dollars), what }" },
      add_bill: { type: "object", description: "{ month: YYYY-MM, charged, basis (what the utility actually charges for that share, dollars) }" },
      add_problem: { type: "object", description: "{ what, since, reportedOn, fixedOn }" },
      draft: { type: "string", enum: ["objection", "repair", "records", "agency"] } } },
    edits: true,
    guide: "mobile_home_park tracks a mobile home park lot dispute and drafts an objection, repair demand, records request or state complaint.",
    run: async (args, ctx) => {
      const M = MobileHomePark, steps = [];
      if (args.set || args.add_notice || args.add_bill || args.add_problem || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = M.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the park"); }
      for (const [k, fn, label] of [["add_notice", M.addNotice, "notice"], ["add_bill", M.addBill, "bill"], ["add_problem", M.addProblem, "problem"]]) {
        if (!args[k]) continue; const r = fn(caseData, args[k]); if (r.error) return ctx.fail(r.error); steps.push(`Added ${label} ${r.item.id}`);
      }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftMobileHomeParkDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: M.read(caseData), analysis: M.analysis(caseData), warnings: M.warnings(caseData), drafted, note: "Money is in cents. The notice period comes from the state's park law, which the user enters. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
