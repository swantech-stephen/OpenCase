// Agent tool for a workers' compensation claim (#822), the same as Workers' comp claim in the menu
(function () {
  AgentTools.register({
    name: "workers_comp",
    description: "Hurt at work: workers' compensation claim. Records the injury, when and how the employer was told, the claim with the state agency, doctor visits and work restrictions, checks received, a denial; computes the notice and claim deadlines from the state's starting points; flags late notice, stopped checks, missed appointments and unauthorized doctors; drafts the written notice of injury, a request for the claim file and a hearing request outline.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ state: GA|FL|TX|CA|NC|US, injuredOn, how, bodyParts, employer, insurer, claimNumber, weeklyWage (dollars), reportedOn, reportedTo, reportedHow: written|verbal, claimFiledOn, deniedOn, backToWorkOn }" },
      add_visit: { type: "object", description: "{ on, provider, authorized (default true), restrictions, nextOn }" },
      add_check: { type: "object", description: "{ on, amount (dollars) }" },
      draft: { type: "string", enum: ["notice", "file", "hearing"], description: "Draft the written notice to the employer, a request for the claim file, or the hearing request outline" } } },
    edits: true,
    guide: "workers_comp tracks a work injury claim: notice and claim deadlines, visits, checks, and drafts.",
    run: async (args, ctx) => {
      const W = WorkersComp, steps = [];
      const dollars = (f, k) => (f && typeof f[k] === "number" ? { ...f, [k]: String(f[k]) } : f);
      if (args.set || args.add_visit || args.add_check || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = W.set(caseData, dollars(args.set, "weeklyWage")); if (r.error) return ctx.fail(r.error); steps.push("Updated the claim"); }
      if (args.add_visit) { const r = W.addVisit(caseData, args.add_visit); if (r.error) return ctx.fail(r.error); steps.push(`Logged the visit on ${r.visit.on}`); }
      if (args.add_check) { const r = W.addCheck(caseData, dollars(args.add_check, "amount")); if (r.error) return ctx.fail(r.error); steps.push(`Logged a ${W.money(r.check.amount)} check`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftWorkersCompDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { claim: W.read(caseData), dates: W.dates(caseData), totals: W.totals(caseData), warnings: W.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
