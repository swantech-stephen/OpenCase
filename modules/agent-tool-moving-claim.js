// Agent tool for moving company claims (#900), the same as Moving company claim in the menu
(function () {
  AgentTools.register({
    name: "moving_claim",
    description: "Moving company claim: movers lost or broke my furniture and belongings, or a moving company is holding my things hostage for more money than the estimate. Records the mover (USDOT and MC numbers), the bill of lading, the valuation (full value or 60 cents a pound), " +
      "the estimate and what was demanded at delivery, each lost or damaged item, and the interstate claim clock: 9 months to file, 30 days to acknowledge, 120 days to decide, arbitration up to $10,000, 2 years to sue after a denial. " +
      "Drafts the written claim, a follow-up, an FMCSA complaint and an arbitration request.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ interstate (true/false), mover, usdot, mc, bolNumber, pickupOn, deliveredOn, valuation: full|released, estimateKind: binding|nonbinding|notToExceed, estimate (dollars), demanded (dollars), claimFiledOn, acknowledgedOn, decidedOn, decision: paid|offer|denied, offer (dollars), notes }" },
      add_items: { type: "array", items: { type: "object" }, description: "[{ what, kind: lost|damaged, value (dollars), repair (dollars), pounds, note }]" },
      remove_item: { type: "string", description: "Item id to remove" },
      draft: { type: "string", enum: ["claim", "followup", "complaint", "arbitration"] } } },
    edits: true,
    guide: "moving_claim handles a household goods mover that lost or damaged belongings or overcharged at delivery: the item list, valuation, the claim clock and drafts.",
    run: async (args, ctx) => {
      const M = MovingClaim, steps = [];
      if (args.set || args.add_items || args.remove_item || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const s = { ...args.set }; ["estimate", "demanded", "offer"].forEach(k => { if (typeof s[k] === "number") s[k] = String(s[k]); });
        const r = M.set(caseData, s); if (r.error) return ctx.fail(r.error); steps.push("Updated the moving claim");
      }
      for (const x of Array.isArray(args.add_items) ? args.add_items : []) {
        const f = { ...(x || {}) }; ["value", "repair", "pounds"].forEach(k => { if (typeof f[k] === "number") f[k] = String(f[k]); });
        const r = M.addItem(caseData, f); if (r.error) return ctx.fail(r.error);
      }
      if (args.add_items?.length) steps.push(`Added ${args.add_items.length} item${args.add_items.length === 1 ? "" : "s"}`);
      if (args.remove_item) { const r = M.removeItem(caseData, args.remove_item); if (r.error) return ctx.fail(r.error); steps.push("Removed an item"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftMovingClaimDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: M.read(caseData), totals: M.totals(caseData), dates: M.dates(caseData), stage: M.stage(caseData), warnings: M.warnings(caseData), drafted, note: "Amounts are in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
