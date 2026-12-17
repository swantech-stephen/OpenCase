// Agent tool for car dealer problems, the same as Car dealer problems in the menu
(function () {
  AgentTools.register({
    name: "car_dealer",
    description: "Car dealer problems after buying a car: no title or registration, yo-yo or spot delivery financing (dealer says the loan fell through and wants the car back), hidden salvage, flood or wreck damage, a rolled-back odometer, add-ons I didn't agree to, or a deposit not returned. " +
      "Records the car, VIN, the deal, the lender, the Buyers Guide and contacts with the dealer; explains the Odometer Act, the FTC Used Car Rule and the Holder Rule; drafts a demand to the dealer, a letter to the lender and a complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ dealer, address, state, car, vin, boughtOn, price (dollars), financed (true/false), lender, buyersGuide: asis|warranty|none, problems: [title|yoyo|damage|odometer|addons|deposit|other], odometerStated, odometerActual, discoveredOn, titleReceivedOn, demandSentOn, demandDays, notes }" },
      add_events: { type: "array", items: { type: "object" }, description: "[{ date: YYYY-MM-DD, kind: call|visit|letter|email|other, who, said }]" },
      remove_event: { type: "string" },
      draft: { type: "string", enum: ["demand", "lender", "complaint"] } } },
    edits: true,
    guide: "car_dealer handles problems with a car dealer after a purchase (title, yo-yo financing, hidden damage, odometer, add-ons): the deal, contacts, rules and drafts.",
    run: async (args, ctx) => {
      const D = CarDealer, steps = [];
      if (args.set || args.add_events || args.remove_event || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const s = { ...args.set }; ["price", "odometerStated", "odometerActual", "demandDays"].forEach(k => { if (typeof s[k] === "number") s[k] = String(s[k]); }); const r = D.set(caseData, s); if (r.error) return ctx.fail(r.error); steps.push("Updated the car deal"); }
      for (const x of Array.isArray(args.add_events) ? args.add_events : []) { const r = D.addEvent(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_events?.length) steps.push(`Added ${args.add_events.length} contact${args.add_events.length === 1 ? "" : "s"}`);
      if (args.remove_event) { const r = D.removeEvent(caseData, args.remove_event); if (r.error) return ctx.fail(r.error); steps.push("Removed a contact"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftCarDealerDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: D.read(caseData), dates: D.dates(caseData), warnings: D.warnings(caseData), drafted, note: "Price is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
