// Agent tool for probation conditions, check-ins, violations and early termination, the same as On probation in the menu (#1062)
(function () {
  AgentTools.register({
    name: "probation",
    description: "The person is on probation: keep track of conditions (community service hours, classes, fees and restitution, testing, no-contact, travel limits), check-ins with the probation officer, violation notices and hearings, " +
      "and when they may ask the court to end probation early. Drafts a compliance summary, a letter to the officer and an outline of a motion for early termination.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ caseNumber, court, county, state, sentencedOn, termMonths, endsOn, officer, officerContact, earlyMonths, earlyRule }" },
      add_condition: { type: "object", description: "{ kind: service|classes|money|testing|no-contact|travel|other, what, needed (hours, sessions or dollars), dueOn }" },
      progress: { type: "object", description: "{ id: K1, add (hours, sessions or dollars), met: true|false }" },
      add_check_in: { type: "object", description: "{ on, done, note }" },
      add_violation: { type: "object", description: "{ noticeOn, what, hearingOn }" },
      draft: { type: "string", enum: ["summary", "officer", "early"] } } },
    edits: true,
    guide: "probation tracks probation conditions, check-ins and violation hearings and drafts a compliance summary, officer letter and early termination outline.",
    run: async (args, ctx) => {
      const P = Probation, steps = [];
      if (args.set || args.add_condition || args.progress || args.add_check_in || args.add_violation || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = P.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated probation"); }
      if (args.add_condition) { const r = P.addCondition(caseData, args.add_condition); if (r.error) return ctx.fail(r.error); steps.push(`Added condition ${r.condition.id}`); }
      if (args.progress) { const { id, ...rest } = args.progress; const r = P.progress(caseData, id, rest); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${id}`); }
      if (args.add_check_in) { const r = P.addCheckIn(caseData, args.add_check_in); if (r.error) return ctx.fail(r.error); steps.push(`Added check-in ${r.checkIn.on}`); }
      if (args.add_violation) { const r = P.addViolation(caseData, args.add_violation); if (r.error) return ctx.fail(r.error); steps.push(`Added violation notice ${r.violation.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftProbationDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: P.read(caseData), analysis: P.analysis(caseData), warnings: P.warnings(caseData), drafted, note: "Money conditions are in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
