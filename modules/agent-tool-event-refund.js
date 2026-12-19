// Agent tool for event tickets when a concert, game or show is cancelled, postponed or moved, the same as the menu panel (#1061)
(function () {
  AgentTools.register({
    name: "event_refund",
    description: "A concert, game or show was cancelled, postponed or moved and the person wants a ticket refund from Ticketmaster, StubHub, a box office or another seller. " +
      "Keeps the order and price with fees, what changed, the refund policy and window, each request, what was offered or refunded and a card dispute, and drafts a refund request, a card dispute letter and an attorney general complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ event, venue, eventOn, seller, sellerKind: primary|resale|venue|other, orderNumber, price, fees, refunded (dollars), paidBy: credit|debit|wallet|other, change: cancelled|postponed|moved|lineup|other, changedOn, newDate, policy, windowEnds, offered: none|cash|credit|partial|denied, refundOn, statementOn, disputeOn, state }" },
      add_request: { type: "object", description: "{ on, how: email|form|chat|phone|letter, said }" },
      draft: { type: "string", enum: ["refund", "dispute", "complaint"] } } },
    edits: true,
    guide: "event_refund tracks a ticket refund for a cancelled or postponed event and drafts the refund request, card dispute and complaint.",
    run: async (args, ctx) => {
      const E = EventRefund, steps = [];
      if (args.set || args.add_request || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = E.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the ticket refund"); }
      if (args.add_request) { const r = E.addRequest(caseData, args.add_request); if (r.error) return ctx.fail(r.error); steps.push(`Logged request ${r.request.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftEventRefundDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: E.read(caseData), analysis: E.analysis(caseData), warnings: E.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
