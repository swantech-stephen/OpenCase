// Agent tool for car lease end charges, the same as Car lease end charges in the menu (#1021)
(function () {
  AgentTools.register({
    name: "car_lease_end",
    description: "Car lease turn-in charges: excess wear and use, excess mileage, disposition fee and missing items on the final lease bill. " +
      "Checks mileage against the odometer, flags normal wear under the lessor's wear guide, charges with no inspection report or photo, and a disposition fee when the customer bought or leased again; drafts a line-by-line dispute, a request for the inspection report or an attorney general complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ lessor, vin, allowedMiles (whole lease), perMile (dollars), startMiles, returnMiles, returnedOn, inspectedOn, gotReport (bool), stayed (bool: bought or leased again), billOn, disputeOn }" },
      add_charge: { type: "object", description: "{ kind: mileage|wear|disposition|missing|other, item, amount (dollars), inGuide: yes|no|'', photo (bool) }" },
      update_charge: { type: "object", description: "{ id: C1, status: open|waived|paid, ...any add_charge field }" },
      draft: { type: "string", enum: ["dispute", "report", "ag"] } } },
    edits: true,
    guide: "car_lease_end checks a car lease's turn-in bill line by line and drafts a dispute, an inspection report request or an attorney general complaint.",
    run: async (args, ctx) => {
      const L = CarLeaseEnd, steps = [];
      if (args.set || args.add_charge || args.update_charge || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = L.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the lease"); }
      if (args.add_charge) { const r = L.addCharge(caseData, args.add_charge); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_charge) { const { id, ...f } = args.update_charge; const r = L.updateCharge(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftCarLeaseEndDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: L.read(caseData), analysis: L.analysis(caseData), warnings: L.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
