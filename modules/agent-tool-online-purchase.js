// Agent tool for an online marketplace purchase, the same as Online marketplace purchase in the menu (#911)
(function () {
  AgentTools.register({
    name: "online_purchase",
    description: "Something I bought online on eBay, Amazon, Etsy, Facebook Marketplace, OfferUp, Mercari or with PayPal never came, wasn't as described, arrived broken, was fake, or the seller disappeared. " +
      "Records the order, seller and payment; shows the platform's buyer protection claim window and the card dispute window with the last day for each; drafts a message to the seller, a claim statement and a card dispute.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ platform: ebay|amazon|etsy|paypal|facebook|offerup|mercari|other, problem: notreceived|notasdescribed|damaged|counterfeit|sellergone|other, item, seller, orderId, price (dollars), paidBy: card|paypal|platform|bank|other, orderedOn, expectedOn, deliveredOn, claimOpenedOn, claimNumber, disputeFiledOn, notes }" },
      add_events: { type: "array", items: { type: "object" }, description: "[{ date: YYYY-MM-DD, kind: message|claim|call|email|other, who, said }]" },
      remove_event: { type: "string" },
      draft: { type: "string", enum: ["seller", "claim", "card"] } } },
    edits: true,
    guide: "online_purchase handles an online marketplace order gone wrong: the platform claim window, the card dispute window, contacts and drafts.",
    run: async (args, ctx) => {
      const O = OnlinePurchase, steps = [];
      if (args.set || args.add_events || args.remove_event || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const s = { ...args.set }; if (typeof s.price === "number") s.price = String(s.price); const r = O.set(caseData, s); if (r.error) return ctx.fail(r.error); steps.push("Updated the order"); }
      for (const x of Array.isArray(args.add_events) ? args.add_events : []) { const r = O.addEvent(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_events?.length) steps.push(`Added ${args.add_events.length} entr${args.add_events.length === 1 ? "y" : "ies"}`);
      if (args.remove_event) { const r = O.removeEvent(caseData, args.remove_event); if (r.error) return ctx.fail(r.error); steps.push("Removed an entry"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftOnlinePurchaseDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: O.read(caseData), windows: O.windows(caseData), warnings: O.warnings(caseData), drafted, note: "Price is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
