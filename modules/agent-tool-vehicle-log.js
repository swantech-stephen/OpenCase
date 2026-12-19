// Agent tool for the vehicle log, the same as Records → Vehicle log (#1108)
(function () {
  AgentTools.register({
    name: "vehicle_log",
    description: "A car or truck's records: service and repair history with odometer readings, repeat repairs for the same problem (lemon law, warranty, auto repair disputes), " +
      "trip and mileage log with business or personal use, a printable service history and a trips CSV. Vehicles are kept in Equipment.",
    parameters: { type: "object", properties: {
      add_vehicle: { type: "object", description: "{ name, make, model, serial (VIN), bought, from }" },
      vehicle: { type: "string", description: "Vehicle id from Equipment; defaults to the first vehicle" },
      log: { type: "array", items: { type: "object" }, description: "Service entries: { date, what: service|repair|inspection|note, text, odometer, cost (dollars) }" },
      trips: { type: "array", items: { type: "object" }, description: "Trips: { on, miles or start and end odometer, from, to, purpose, business (true/false) }" },
      remove_trip: { type: "string" },
      year: { type: "string", description: "Limit totals and the printout to a year" },
      draft: { type: "boolean", description: "Put the service history in a draft" } } },
    edits: true,
    guide: "vehicle_log keeps a vehicle's service and repair history with odometer, flags repeat repairs, logs trips and prints the history.",
    run: async (args, ctx) => {
      const V = VehicleLog, steps = [];
      if (["add_vehicle", "log", "trips", "remove_trip", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const ok = (r, s) => { if (r.error) throw new Error(r.error); steps.push(s(r)); return r; };
      let id = args.vehicle;
      try {
        if (args.add_vehicle) id = ok(Equipment.add(caseData, { ...args.add_vehicle, kind: "vehicle" }), r => `Added vehicle ${r.item.name}`).item.id;
        id = id || V.vehicles(caseData)[0]?.id;
        for (const x of (Array.isArray(args.log) ? args.log : []).slice(0, 100)) ok(Equipment.logEntry(caseData, id, { date: x.date, what: x.what, text: x.text, cost: x.cost, hours: x.odometer ?? x.hours ?? "" }), r => `Logged ${r.entry.what} ${r.entry.date}`);
        for (const t of (Array.isArray(args.trips) ? args.trips : []).slice(0, 200)) ok(V.addTrip(caseData, { vehicleId: id, ...t }), r => `Added trip ${r.trip.id}`);
        if (args.remove_trip) ok(V.removeTrip(caseData, args.remove_trip), () => `Removed ${args.remove_trip}`);
      } catch (err) { if (steps.length) saveCaseState(); return ctx.fail(err.message); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftVehicleHistory(id, { year: args.year || "" }); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const v = V.vehicles(caseData).find(x => x.id === id);
      return { result: { vehicles: V.vehicles(caseData).map(x => ({ id: x.id, name: x.name, vin: x.serial })), vehicle: v ? { ...v, repeatRepairs: V.repeatRepairs(v), odometer: V.odometer(v) } : null, totals: V.totals(caseData, { year: args.year || "" }), warnings: V.warnings(caseData), drafted, note: "Records only. Don't give tax advice about mileage or say whether a vehicle qualifies under a lemon law." }, step: steps.length ? { text: steps.slice(0, 6).join("; ") + (steps.length > 6 ? `; and ${steps.length - 6} more` : "") } : undefined };
    }
  });
})();
