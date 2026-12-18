// Agent tool for hospital financial assistance, the same as Hospital financial assistance in the menu (#1020)
(function () {
  AgentTools.register({
    name: "hospital_aid",
    description: "Hospital financial assistance (charity care) for hospital bills: compares household income with the poverty guideline and the hospital's policy limits, tracks the 240-day application window, flags credit reporting, lawsuits or other collection before 120 days or while an application is pending, " +
      "and drafts the application cover letter, a request to pause collection or an appeal.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ hospital, nonprofit: yes|no|'', fullPct, discountPct (percent of poverty guideline), household (people), income (yearly, dollars), firstBillOn, appliedOn, docsRequestedOn, docsSentOn, decision: full|partial|denied|'', decidedOn }" },
      add_bill: { type: "object", description: "{ date, account, amount (dollars), paid (dollars) }" },
      add_collection: { type: "object", description: "{ date, action: collector|report|lawsuit|sold|lien|garnish|care, by }" },
      remove: { type: "string", description: "A bill or collection id like B1 or C1" },
      draft: { type: "string", enum: ["application", "pause", "appeal"] } } },
    edits: true,
    guide: "hospital_aid checks hospital charity care eligibility and collection timing, and drafts the application, a pause-collection request or an appeal.",
    run: async (args, ctx) => {
      const H = HospitalAid, steps = [];
      if (args.set || args.add_bill || args.add_collection || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = H.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the application"); }
      if (args.add_bill) { const r = H.addBill(caseData, args.add_bill); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.add_collection) { const r = H.addCollection(caseData, args.add_collection); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.remove) { const r = H.remove(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftHospitalAidDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: H.read(caseData), analysis: H.analysis(caseData), warnings: H.warnings(caseData), drafted, note: `Money is in cents. Poverty guideline year ${H.FPL.year}. Documents are added from the panel.` }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
