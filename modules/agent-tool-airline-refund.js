// Agent tool for airline refunds and delays (#839), the same as Airline refunds in the menu
(function () {
  AgentTools.register({
    name: "airline_refund",
    description: "Airline refund, flight canceled, flight delayed, schedule change, bumped or denied boarding, lost, delayed or damaged luggage or bag. Records the airline, flight, what happened, the fare, how it was paid, expenses and what was offered; says whether a refund or compensation is likely owed under DOT rules; tracks the refund due date and bag claim windows; drafts a refund or compensation request, a bag claim and a complaint to the Department of Transportation.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ airline, flight, confirmation, flightOn, what: cancel|change|delay|denied|bag-lost|bag-delayed|bag-damaged, international: yes|no, delayHours, acceptedAlt: yes|no, offered, fare, expenses (dollars), paidBy: card|cash|miles|voucher, refundAskedOn, refundOn, bagReportedOn, bagReceivedOn, complaintOn, cardDisputeOn }" },
      draft: { type: "string", enum: ["refund", "bag", "complaint"], description: "Draft the refund or compensation request, the bag claim or the DOT complaint" } } },
    edits: true,
    guide: "airline_refund handles canceled, changed or delayed flights, bumping and bag problems.",
    run: async (args, ctx) => {
      const A = AirlineRefund, steps = [];
      if (args.set || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const f = { ...args.set };
        ["fare", "expenses"].forEach(k => { if (typeof f[k] === "number") f[k] = String(f[k]); });
        const r = A.set(caseData, f); if (r.error) return ctx.fail(r.error); saveCaseState(); steps.push("Updated the trip");
      }
      let drafted = null;
      if (args.draft) { const r = draftAirlineDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { trip: A.read(caseData), refundOwed: A.refundOwed(caseData), bumpPercent: A.bumpPercent(caseData), dates: A.dates(caseData), warnings: A.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
