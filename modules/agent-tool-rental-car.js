// Agent tool for a rental car company billing me for damage, the same as Rental car damage claim in the menu (#922)
(function () {
  AgentTools.register({
    name: "rental_car",
    description: "A rental car company (car rental) says I damaged the rental car and bills me for repairs, loss of use, diminished value or fees. " +
      "Records the rental, how it was returned, photos, coverage (damage waiver, my auto insurance, my credit card's rental benefit) and each charge I agree with or dispute; " +
      "shows the card benefit and card dispute windows; drafts a dispute that asks for their records and a notice to the card's rental benefit.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ company, location, agreement, state, pickedUpOn, returnedOn, returnedHow: agent|alone|afterhours, photosOut, photosIn, waiver, ownPolicy, cardBenefit (true/false), billedOn, chargedOn, disputedOn, benefitClaimOn, notes }" },
      add_charges: { type: "array", items: { type: "object" }, description: "[{ kind: repair|lossofuse|diminished|admin|appraisal|towing|other, desc, amount (dollars), agree (true/false) }]" },
      remove: { type: "string", description: "id of a charge" },
      draft: { type: "string", enum: ["dispute", "benefit"] } } },
    edits: true,
    guide: "rental_car handles a rental car damage bill: the return, coverage, each charge, card windows and drafts.",
    run: async (args, ctx) => {
      const R = RentalCar, steps = [];
      if (args.set || args.add_charges || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = R.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the rental"); }
      for (const x of Array.isArray(args.add_charges) ? args.add_charges : []) { const r = R.addCharge(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_charges?.length) steps.push(`Added ${args.add_charges.length} charge${args.add_charges.length === 1 ? "" : "s"}`);
      if (args.remove) { const r = R.removeCharge(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed a charge"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftRentalCarDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: R.read(caseData), totals: R.totals(caseData), dates: R.dates(caseData), warnings: R.warnings(caseData), drafted, note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
