// Agent tool for lost or damaged package claims, the same as Lost or damaged package in the menu (#1018)
(function () {
  AgentTools.register({
    name: "package_claim",
    description: "Lost, stolen, misdelivered or damaged package claims with USPS, UPS, FedEx, DHL, Amazon delivery or another carrier, and the seller's refund. " +
      "Records each shipment with tracking, value and dates, works out the carrier's typical claim window, flags claims near the deadline, too early, missing proof or above coverage, and drafts a carrier claim, a seller refund request or a card dispute.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ payWith: credit|debit|other }" },
      add_shipment: { type: "object", description: "{ carrier: usps|ups|fedex|dhl|amazon|other, tracking, seller, item, value (dollars), insured (declared value, dollars), shippedOn, expectedOn, deliveredOn, problem: lost|misdelivered|damaged|missing|late, noticedOn, proof (true if they have a receipt), sellerOn, sellerAnswer: waiting|refunded|carrier|refused, claimOn, claimNo, paid (dollars) }" },
      update_shipment: { type: "object", description: "{ id: S1, status: open|paid|denied|resolved, ...any add_shipment field }" },
      draft: { type: "string", enum: ["carrier", "seller", "card"] },
      shipment: { type: "string", description: "For draft: one shipment id like S1; omit for every open shipment with a problem" } } },
    edits: true,
    guide: "package_claim records lost or damaged shipments, their claim windows, and drafts the carrier claim, seller refund request or card dispute.",
    run: async (args, ctx) => {
      const P = PackageClaim, steps = [];
      if (args.set || args.add_shipment || args.update_shipment || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = P.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated payment method"); }
      if (args.add_shipment) { const r = P.addShipment(caseData, args.add_shipment); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_shipment) { const { id, ...f } = args.update_shipment; const r = P.updateShipment(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftPackageClaimDoc(args.draft, args.shipment || ""); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: P.read(caseData), analysis: P.analysis(caseData), warnings: P.warnings(caseData), drafted, note: "Money is in cents. Claim windows are typical, not exact. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
