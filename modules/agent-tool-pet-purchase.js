// Agent tool for a sick pet from a breeder or store, the same as the menu panel (#1041)
(function () {
  AgentTools.register({
    name: "pet_purchase",
    description: "The puppy or kitten I bought from a breeder, pet store or online seller got sick or has a congenital defect: puppy lemon law, vet bills, refund or replacement, papers never delivered. " +
      "Records the purchase and vet visits and drafts a demand to the seller, an agency complaint or a small claims outline.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ seller, sellerKind: breeder|store|online|rescue, pet, boughtOn, price (dollars), papersPromised, papersReceived, illnessDays, congenitalDays, noticeDays, notifiedOn }" },
      add_visit: { type: "object", description: "{ date, diagnosis, congenital, cost (dollars), certified }" },
      update_visit: { type: "object", description: "{ id, diagnosis, congenital, cost, certified }" },
      remove_visit: { type: "string", description: "A visit id like V1" },
      draft: { type: "string", enum: ["demand", "complaint", "claims"] } } },
    edits: true,
    guide: "pet_purchase tracks a sick pet bought from a seller, vet visits and the state's windows and drafts a demand, an agency complaint or a small claims outline.",
    run: async (args, ctx) => {
      const P = PetPurchase, steps = [];
      if (["set", "add_visit", "update_visit", "remove_visit", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = P.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the purchase"); }
      if (args.add_visit) { const r = P.addVisit(caseData, args.add_visit); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_visit) { const r = P.updateVisit(caseData, args.update_visit.id, args.update_visit); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (args.remove_visit) { const r = P.removeVisit(caseData, args.remove_visit); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove_visit}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftPetPurchaseDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: P.read(caseData), analysis: P.analysis(caseData), warnings: P.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
