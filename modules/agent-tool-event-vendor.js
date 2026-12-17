// Agent tool for a wedding or event vendor dispute, the same as Wedding or event vendor in the menu (#970)
(function () {
  AgentTools.register({
    name: "event_vendor",
    description: "A wedding or event vendor (venue, photographer, caterer, planner, DJ, florist) cancelled, didn't show up, delivered only part, or won't refund a non-refundable deposit. " +
      "Records the contract's cancellation and force majeure clauses and each payment, works out the refund to ask for, and drafts a refund demand letter, a card dispute statement and a state attorney general complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ vendor, service: venue|photo|catering|planner|music|flowers|rentals|attire|other, contractOn, eventOn, state, total (dollars), cancelClause, forceMajeure, problem: cancelled|noshow|partial|poor|mine|event, cancelledOn, whatHappened, refunded (dollars), vendorKeeps (dollars), valueDelivered (dollars), demandSentOn, responseDays, answer }" },
      add_payment: { type: "object", description: "{ amount (dollars), on, method: card|debit|transfer|app|check|cash }" },
      draft: { type: "string", enum: ["demand", "card", "complaint"] } } },
    edits: true,
    guide: "event_vendor works out the refund owed by a wedding or event vendor and drafts the demand, card dispute statement and complaint.",
    run: async (args, ctx) => {
      const V = EventVendor, steps = [];
      if (args.set || args.add_payment || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = V.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the vendor dispute"); }
      if (args.add_payment) { const r = V.addPayment(caseData, args.add_payment); if (r.error) return ctx.fail(r.error); steps.push(`Logged payment ${r.payment.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftEventVendorDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: V.read(caseData), analysis: V.analysis(caseData), warnings: V.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
