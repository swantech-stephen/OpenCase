// Agent tool for a dog bite injury claim, the same as Bitten by a dog in the menu (#1060)
(function () {
  AgentTools.register({
    name: "dog_bite",
    description: "A dog bit you or your child: dog bite injury claim against the owner and their homeowner's or renter's insurance. " +
      "Keeps the bite, the dog and owner, the animal control report and rabies status, doctor visits, costs and the time limit, and drafts a notice of claim, a demand letter and a small claims outline.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ bittenOn, place, whatHappened, witnesses, victim, dogName, dogDescription, owner, ownerAddress, ownerInsurer, policyNumber, claimNumber, adjuster, priorBites, animalControlOn, reportNumber, rabies: unknown|current|observation|not-current, injuries, medicalBills, lostWages, otherCosts, demandAmount (dollars), lienHolder, fileBy, state, noticeSentOn, demandSentOn, responseDays, offer }" },
      add_visit: { type: "object", description: "{ on, what }: a doctor visit or treatment" },
      draft: { type: "string", enum: ["notice", "demand", "small"] } } },
    edits: true,
    guide: "dog_bite tracks a dog bite injury claim (animal control, rabies, treatment, the owner's insurance) and drafts the notice, demand and small claims outline.",
    run: async (args, ctx) => {
      const D = DogBite, steps = [];
      if (args.set || args.add_visit || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = D.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the dog bite claim"); }
      if (args.add_visit) { const r = D.addVisit(caseData, args.add_visit); if (r.error) return ctx.fail(r.error); steps.push(`Added visit ${r.visit.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftDogBiteDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: D.read(caseData), analysis: D.analysis(caseData), warnings: D.warnings(caseData), drafted, note: "Money is in cents. Photos and records are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
