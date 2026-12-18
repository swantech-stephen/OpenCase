// Agent tool for a gig or app worker deactivation, the same as Deactivated by a gig app in the menu (#980)
(function () {
  AgentTools.register({
    name: "gig_deactivation",
    description: "A rideshare, delivery or freelance app (Uber, Lyft, DoorDash, Instacart, Upwork and similar) deactivated a worker's account or is holding earnings. " +
      "Records the account, the stated reason, facts that answer it, held and lost earnings, the appeal and a data request, and drafts an appeal, a request for the data behind the decision and a demand for held pay.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ platform, work: rideshare|delivery|freelance|other, accountId, startedOn, jobs, rating, deactivatedOn, reasonKind: rating|complaint|background|fraud|documents|unknown|other, reason, arbitration: yes|no|unsure, held (dollars), weekly (dollars), appealDays, appealSentOn, answerOn, answer, dataAskedOn, dataGotOn }" },
      add_evidence: { type: "object", description: "{ on, what }: a fact that answers the stated reason" },
      draft: { type: "string", enum: ["appeal", "data", "payment"] } } },
    edits: true,
    guide: "gig_deactivation tracks an app worker's deactivation and drafts the appeal, data request and held-pay demand.",
    run: async (args, ctx) => {
      const G = GigDeactivation, steps = [];
      if (args.set || args.add_evidence || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = G.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the deactivation"); }
      if (args.add_evidence) { const r = G.addEvidence(caseData, args.add_evidence); if (r.error) return ctx.fail(r.error); steps.push(`Added fact ${r.item.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftGigDeactivationDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: G.read(caseData), analysis: G.analysis(caseData), warnings: G.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
