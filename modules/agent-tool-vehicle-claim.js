// Agent tool for a vehicle with repeat repairs (#793), the same as Vehicle repairs and lemon law in the menu
(function () {
  AgentTools.register({
    name: "vehicle_claim",
    description: "A car or truck that keeps going back to the shop (lemon law): the vehicle, VIN, dealer and manufacturer, each repair visit with dates, miles, the problem and the repair order, attempts per problem and days out of service against the state's lemon law numbers, and a notice to the manufacturer.",
    parameters: { type: "object", properties: {
      vehicle: { type: "object", description: `Vehicle fields: ${VehicleClaim.FIELDS.join(", ")} (condition new|used; state ${Object.keys(VehicleClaim.STATES).join("|")})` },
      visit: { type: "object", description: "Add one: { inOn, outOn, miles, problem, work, ro, safety }" },
      draft: { type: "boolean", description: "Draft the notice to the manufacturer" } } },
    edits: true,
    guide: "vehicle_claim keeps a lemon law record of repair visits, checks it against the state's numbers, and drafts a notice to the manufacturer.",
    run: async (args, ctx) => {
      if (args.vehicle || args.visit || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const steps = [];
      if (args.vehicle) { const r = VehicleClaim.set(caseData, args.vehicle); if (r.error) return ctx.fail(r.error); steps.push("Updated the vehicle"); }
      if (args.visit) { const r = VehicleClaim.addVisit(caseData, args.visit); if (r.error) return ctx.fail(r.error); steps.push(`Added the repair visit on ${r.visit.inOn}`); }
      if (args.vehicle || args.visit) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftVehicleNotice(); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const k = VehicleClaim.check(caseData);
      return { result: { vehicle: VehicleClaim.read(caseData), state: k.state, law: k.rule.law, totals: k.totals, met: k.met, period: k.period, warnings: VehicleClaim.warnings(caseData), drafted },
        step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
