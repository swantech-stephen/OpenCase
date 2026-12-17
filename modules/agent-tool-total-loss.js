// Agent tool for a car insurer's total-loss offer, the same as Total-loss offer in the menu (#960)
(function () {
  AgentTools.register({
    name: "total_loss",
    description: "Car totaled and the insurance company's total-loss offer (actual cash value) is too low: the valuation report's comparables and errors (wrong trim, missing options, mileage, condition), my own comparable listings and their median, sales tax and title fees, the deductible, and the appraisal clause. " +
      "Drafts a counteroffer, a demand for appraisal, or a state insurance department complaint. (The accident itself: use car_accident.)",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ insurer, claimNo, policyNo, state, lossOn, offerOn, offer (dollars), deductible (dollars), taxRate (percent), fees (dollars), taxIncluded, feesIncluded, loanPayoff (dollars), year, make, model, trim, mileage, condition, options, respondBy, counterSentOn, appraisalDemandedOn, settledOn, settledAmount (dollars) }" },
      add_comps: { type: "array", items: { type: "object" }, description: "[{ desc, price (dollars), mileage, distance (miles away), source, listedOn, url }]" },
      remove_comp: { type: "string" },
      add_errors: { type: "array", items: { type: "object" }, description: "[{ what, theirs (what the report says), actual }]" },
      remove_error: { type: "string" },
      draft: { type: "string", enum: ["counter", "appraisal", "complaint"] } } },
    edits: true,
    guide: "total_loss compares a car total-loss offer with comparables and report errors and drafts the counteroffer, appraisal demand or complaint.",
    run: async (args, ctx) => {
      const T = TotalLoss, steps = [];
      if (args.set || args.add_comps || args.remove_comp || args.add_errors || args.remove_error || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = T.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the claim"); }
      for (const x of Array.isArray(args.add_comps) ? args.add_comps : []) { const r = T.addComp(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_comps?.length) steps.push(`Added ${args.add_comps.length} comparable${args.add_comps.length === 1 ? "" : "s"}`);
      if (args.remove_comp) { const r = T.removeComp(caseData, args.remove_comp); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove_comp}`); }
      for (const x of Array.isArray(args.add_errors) ? args.add_errors : []) { const r = T.addError(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_errors?.length) steps.push(`Added ${args.add_errors.length} report error${args.add_errors.length === 1 ? "" : "s"}`);
      if (args.remove_error) { const r = T.removeError(caseData, args.remove_error); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove_error}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftTotalLossDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: T.read(caseData), analysis: T.analysis(caseData), warnings: T.warnings(caseData), drafted, note: "Money is in cents. Proof files are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
