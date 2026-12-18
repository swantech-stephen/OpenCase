// Agent tool for a pet hurt or killed in someone's care, the same as Pet hurt in someone's care in the menu (#972)
(function () {
  AgentTools.register({
    name: "pet_injury",
    description: "A dog, cat or other pet was hurt or died at the vet (veterinary malpractice), a groomer, a boarding kennel, daycare, a pet sitter or a trainer. " +
      "Keeps a timeline, the records request, a second vet's opinion and the costs (vet bills, the pet's value), and drafts a records request, a demand letter and a veterinary board or consumer complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ petName, species, breed, ageYears, provider, providerType: vet|groomer|boarding|daycare|trainer|other, license, state, careOn, outcome: injured|recovered|died, whatHappened, recordsAskedOn, recordsGotOn, secondVet, secondOn, secondSays, vetBills (dollars), value (dollars), otherCosts (dollars), demandSentOn, responseDays, answer }" },
      add_event: { type: "object", description: "{ on, what }: a step in the timeline" },
      draft: { type: "string", enum: ["records", "demand", "board"] } } },
    edits: true,
    guide: "pet_injury tracks a pet hurt or killed in a vet's, groomer's or kennel's care and drafts the records request, demand and complaint.",
    run: async (args, ctx) => {
      const P = PetInjury, steps = [];
      if (args.set || args.add_event || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = P.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the pet injury"); }
      if (args.add_event) { const r = P.addEvent(caseData, args.add_event); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.event.id} to the timeline`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftPetInjuryDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: P.read(caseData), analysis: P.analysis(caseData), warnings: P.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
