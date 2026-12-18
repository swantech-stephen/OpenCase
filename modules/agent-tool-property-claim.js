// Agent tool for a homeowners or renters insurance claim, the same as Home or renters insurance claim in the menu (#1030)
(function () {
  AgentTools.register({
    name: "property_claim",
    description: "Homeowners, renters or condo insurance claim after fire, water, wind, hail or theft: an insurer that won't acknowledge, decide or pay, contents depreciated or paid short, depreciation held back on replaced items, extra living costs, a denial without policy language, appraisal and the policy's suit deadline. " +
      "Records the policy, claim and contents inventory and drafts a proof of loss, a claim file request, an appraisal demand or an insurance department complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ insurer, policyNo, kind: home|renters|condo, valuation: rcv|acv, limitContents, deductible (dollars), suitYears, lossOn, cause: fire|water|wind|theft|other, reportedOn, claimNo, adjuster, ackOn, proofOn, decision: paid|partial|denied, decidedOn, citesPolicy (true/false), ale, alePaid (dollars) }" },
      add_item: { type: "object", description: "{ what, age (years), cost, rcv (replacement cost), paid, held (depreciation held back), replaced (true/false) } dollars" },
      update_item: { type: "object", description: "{ id: I1, ...any add_item field }" },
      remove_item: { type: "string", description: "An item id like I1" },
      draft: { type: "string", enum: ["proof", "file", "appraisal", "complaint"] } } },
    edits: true,
    guide: "property_claim tracks a home or renters insurance claim and drafts a proof of loss, a claim file request, an appraisal demand or an insurance department complaint.",
    run: async (args, ctx) => {
      const P = PropertyClaim, steps = [];
      if (args.set || args.add_item || args.update_item || args.remove_item || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = P.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the claim"); }
      if (args.add_item) { const r = P.addItem(caseData, args.add_item); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_item) { const { id, ...f } = args.update_item; const r = P.updateItem(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (args.remove_item) { const r = P.removeItem(caseData, args.remove_item); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove_item}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftPropertyClaimDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: P.read(caseData), analysis: P.analysis(caseData), warnings: P.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
