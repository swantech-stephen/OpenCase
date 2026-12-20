// Agent tool for a tenant's repair problems (#805), the same as Repairs for a tenant in the menu
(function () {
  AgentTools.register({
    name: "tenant_repairs",
    description: "A landlord who won't make repairs (leaks, mold, no heat or hot water, pests, broken locks): list each problem with photos, log written repair requests, a housing code inspection and any notice to vacate (possible retaliation), show the state's duty to repair and remedies to check (repair and deduct, rent withholding), and draft a repair request letter or an inspection request.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ landlord, landlordAddress, property, state: GA|FL|TX|CA|NC|US, noticeDays, rentCurrent, inspectionOn, inspectionResult, noticeToVacateOn }" },
      add_problem: { type: "object", description: "{ room, what, startedOn, severity: urgent|serious|minor, exhibitIds }" },
      fix_problem: { type: "object", description: "{ id, fixedOn }" },
      add_request: { type: "object", description: "{ on, how: letter|email|text|portal|phone|person, problemIds, answer }" },
      add_visit: { type: "object", description: "A check after it was reported: { id (P1), on, result: still|partly|fixed, note }" },
      letter: { type: "string", enum: ["request", "inspection"], description: "Draft the repair request to the landlord, or the request for a housing code inspection" } } },
    edits: true,
    guide: "tenant_repairs tracks a tenant's repair problems, requests and each visit after (still broken, partly fixed, fixed; days open), lists state remedies to check, and drafts letters.",
    run: async (args, ctx) => {
      const T = TenantRepairs, steps = [];
      if (args.set || args.add_problem || args.fix_problem || args.add_request || args.add_visit || args.letter) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = T.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the rental"); }
      if (args.add_problem) { const r = T.addProblem(caseData, args.add_problem); if (r.error) return ctx.fail(r.error); steps.push(`Added "${r.problem.what}"`); }
      if (args.fix_problem) { const r = T.updateProblem(caseData, args.fix_problem.id, { fixedOn: args.fix_problem.fixedOn }); if (r.error) return ctx.fail(r.error); steps.push(`Marked "${r.problem.what}" fixed`); }
      if (args.add_request) { const r = T.addRequest(caseData, args.add_request); if (r.error) return ctx.fail(r.error); steps.push(`Logged the request of ${r.request.on}`); }
      if (args.add_visit) { const r = T.addVisit(caseData, args.add_visit.id, args.add_visit); if (r.error) return ctx.fail(r.error); steps.push(`Logged ${r.visit.on}: "${r.problem.what}" ${T.VISIT[r.visit.result].toLowerCase()}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.letter) { const r = draftTenantLetter(args.letter); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { repairs: T.read(caseData), status: T.status(caseData), timeline: T.timeline(caseData), warnings: T.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
