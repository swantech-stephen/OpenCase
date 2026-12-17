// Agent tool for airline refunds and delays (#839), the same as Airline refunds in the menu
(function () {
  AgentTools.register({
    name: "airline_refund",
    description: "Airline refund, flight canceled, flight delayed, schedule change, bumped or denied boarding, lost, delayed or damaged luggage, suitcase or bag (clothes and toiletries bought while waiting). Records the airline, flight, what happened, the fare, how it was paid, expenses and what was offered; says whether a refund or compensation is likely owed under DOT rules; tracks the refund due date and bag claim windows; lists bag claim items (contents and things bought while waiting) with values and receipts and totals the claim with the bag fee; drafts a refund or compensation request, an itemized bag claim and a complaint to the Department of Transportation.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ airline, flight, confirmation, flightOn, what: cancel|change|delay|denied|bag-lost|bag-delayed|bag-damaged, international: yes|no, delayHours, acceptedAlt: yes|no, offered, fare, expenses (dollars), paidBy: card|cash|miles|voucher, refundAskedOn, refundOn, bagReportedOn, bagReceivedOn, complaintOn, cardDisputeOn, fileRef (bag report number), bagFee (dollars) }" },
      add_bag_items: { type: "array", items: { type: "object" }, description: "Bag claim items: [{ label, value (dollars), kind: contents (in the bag, lost or damaged)|interim (bought while the bag was delayed), receipt: true|false }]" },
      remove_bag_item: { type: "string", description: "Item id (I1, I2...) to remove" },
      draft: { type: "string", enum: ["refund", "bag", "complaint"], description: "Draft the refund or compensation request, the bag claim or the DOT complaint" } } },
    edits: true,
    guide: "airline_refund handles canceled, changed or delayed flights, bumping and bag problems.",
    run: async (args, ctx) => {
      const A = AirlineRefund, steps = [];
      if (args.set || args.draft || args.add_bag_items || args.remove_bag_item) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const f = { ...args.set };
        ["fare", "expenses", "bagFee"].forEach(k => { if (typeof f[k] === "number") f[k] = String(f[k]); });
        const r = A.set(caseData, f); if (r.error) return ctx.fail(r.error); saveCaseState(); steps.push("Updated the trip");
      }
      for (const x of Array.isArray(args.add_bag_items) ? args.add_bag_items : []) { const f = { ...(x || {}) }; if (typeof f.value === "number") f.value = String(f.value); const r = A.addBagItem(caseData, f); if (r.error) return ctx.fail(r.error); }
      if (args.add_bag_items?.length) { saveCaseState(); steps.push(`Added ${args.add_bag_items.length} bag claim item${args.add_bag_items.length === 1 ? "" : "s"}`); }
      if (args.remove_bag_item) { const r = A.removeBagItem(caseData, args.remove_bag_item); if (r.error) return ctx.fail(r.error); saveCaseState(); steps.push("Removed a bag claim item"); }
      let drafted = null;
      if (args.draft) { const r = draftAirlineDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { trip: A.read(caseData), refundOwed: A.refundOwed(caseData), bumpPercent: A.bumpPercent(caseData), dates: A.dates(caseData), bag: A.bagTotals(caseData), warnings: A.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
