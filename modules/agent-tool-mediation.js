// Agent tools for mediation (#530), the same as the Mediation window
(function () {
  AgentTools.register({
    name: "mediation_prep",
    description: "Mediation: the private prep sheet (best, likely and worst outcome, chance of winning, costs to trial, walk-away number, latest offers), the other side's likely arguments, questions for the mediator and logged sessions. Can save prep numbers the person gives (they are the person's own estimates) or draft the confidential mediation statement (draft: true).",
    parameters: { type: "object", properties: {
      date: { type: "string" }, mediator: { type: "string" }, best: { type: "string" }, likely: { type: "string" }, worst: { type: "string" },
      chance: { type: "number", description: "Percent, the person's own estimate" }, costsToTrial: { type: "string" }, walkAway: { type: "string" },
      draft: { type: "boolean", description: "Draft the confidential mediation statement" } } },
    edits: true,
    guide: "mediation_prep reads and saves the private mediation prep sheet and drafts the mediation statement.",
    run: async (args, ctx) => {
      const fields = {};
      ["date", "mediator", "best", "likely", "worst", "chance", "costsToTrial", "walkAway"].forEach(k => { if (args[k] !== undefined && args[k] !== "") fields[k] = args[k]; });
      if (Object.keys(fields).length || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (Object.keys(fields).length) saveMediationPrep(fields);
      if (args.draft) makeMediationStatement();
      const m = Mediation.state(caseData);
      return { result: { meeting: { date: m.date, mediator: m.mediator }, numbers: Mediation.numbers(caseData), theirArguments: Mediation.theirArguments(caseData), questions: Mediation.QUESTIONS, sessions: m.sessions, note: Mediation.NOTE },
        step: args.draft ? { text: "Drafted the mediation statement" } : Object.keys(fields).length ? { text: "Saved the mediation prep" } : undefined };
    }
  });
  AgentTools.register({
    name: "log_mediation_session",
    description: "Logs how a mediation session ended: settled, settled in part, impasse or continued, with the next date.",
    parameters: { type: "object", properties: { date: { type: "string" }, result: { type: "string", enum: Object.keys(Mediation.RESULTS) }, next: { type: "string" }, notes: { type: "string" } }, required: ["result"] },
    edits: true,
    guide: "log_mediation_session records a mediation result.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const out = logMediationSession(args);
      return out.error ? ctx.fail(out.error) : { result: { ok: true, id: out.session.id }, step: { text: `Mediation ${Mediation.RESULTS[out.session.result].toLowerCase()}` } };
    }
  });
})();
