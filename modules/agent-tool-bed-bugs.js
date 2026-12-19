// Agent tool for bed bugs in a rental or hotel, the same as Bed bugs in the menu (#1063)
(function () {
  AgentTools.register({
    name: "bed_bugs",
    description: "Bed bugs in an apartment, rental home or hotel: written notice to the landlord or hotel, inspections and professional pest control treatment, bites and medical costs, belongings thrown away or cleaned, and room charges. " +
      "Drafts a notice demanding treatment, a demand for reimbursement and a complaint to the health or housing department.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ place: rental|hotel, where, unit, owner, foundOn, stayFrom, stayTo, noticeOn, noticeHow: letter|email|portal|text|in-person|desk, answerDays, bites, medicalCost, charges (dollars), city, state, complaintOn }" },
      add_treatment: { type: "object", description: "{ on, company, professional (true if a licensed pest control company), result: pending|cleared|returned|partial, followUpOn }" },
      add_item: { type: "object", description: "{ what, action: thrown|cleaned, cost (dollars) }" },
      draft: { type: "string", enum: ["notice", "reimburse", "complaint"] } } },
    edits: true,
    guide: "bed_bugs tracks bed bugs in a rental or hotel (notice, treatments, losses) and drafts the notice, reimbursement demand and complaint.",
    run: async (args, ctx) => {
      const B = BedBugs, steps = [];
      if (args.set || args.add_treatment || args.add_item || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = B.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated bed bugs"); }
      if (args.add_treatment) { const r = B.addTreatment(caseData, args.add_treatment); if (r.error) return ctx.fail(r.error); steps.push(`Added treatment ${r.treatment.id}`); }
      if (args.add_item) { const r = B.addItem(caseData, args.add_item); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.what}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftBedBugsDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: B.read(caseData), analysis: B.analysis(caseData), warnings: B.warnings(caseData), drafted, note: "Money is in cents. Photos and reports are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
