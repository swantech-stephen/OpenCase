// Agent tool for funeral home charges under the FTC Funeral Rule, the same as Funeral home charges in the menu (#937)
(function () {
  AgentTools.register({
    name: "funeral_home",
    description: "Funeral home charges and the FTC Funeral Rule: overcharged or charged for things the family didn't choose at a funeral home or cremation, embalming without permission, a casket required for cremation, a fee for a casket bought elsewhere, no General Price List or itemized statement, a prepaid (preneed) funeral contract. " +
      "Records the charges against the price list, flags what the rule addresses, totals what to ask back, and drafts the request and refund letter, a state funeral board complaint and an FTC report.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ home, state (two letters), deceased, arrangedOn, gpl: yes|late|no, statement: yes|no, handlingFee (dollars), demandOn, refundedOn, notes, flags: { package|cremationCasket|embalming|embalmingRequired|outsideCasket|phone|cashAdvance|protective: true/false }, preneed: { paidTo, amount, paidOn, trust: yes|no } }" },
      add_items: { type: "array", items: { type: "object" }, description: "[{ label, quoted (dollars, from the price list), charged (dollars), wanted (false if the family didn't choose it), cashAdvance }]" },
      update_item: { type: "object", description: "{ id, ...fields to change }" },
      remove_item: { type: "string" },
      draft: { type: "string", enum: ["request", "board", "ftc"] } } },
    edits: true,
    guide: "funeral_home checks funeral home charges against the FTC Funeral Rule and drafts the refund request and complaints.",
    run: async (args, ctx) => {
      const F = FuneralHome, steps = [];
      if (args.set || args.add_items || args.update_item || args.remove_item || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = F.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the arrangements"); }
      for (const x of Array.isArray(args.add_items) ? args.add_items : []) { const r = F.addItem(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_items?.length) steps.push(`Added ${args.add_items.length} charge${args.add_items.length === 1 ? "" : "s"}`);
      if (args.update_item) { const { id, ...f } = args.update_item; const r = F.updateItem(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push("Updated a charge"); }
      if (args.remove_item) { const r = F.removeItem(caseData, args.remove_item); if (r.error) return ctx.fail(r.error); steps.push("Removed a charge"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftFuneralHomeDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: F.read(caseData), totals: F.totals(caseData), refund: F.refundItems(caseData), warnings: F.warnings(caseData), drafted, note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
