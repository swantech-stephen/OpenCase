// Agent tool for pesticide application records, the same as Records → Pesticide records (#1097)
(function () {
  AgentTools.register({
    name: "pesticide_records",
    description: "Pesticide, herbicide and insecticide spray application records on a farm (restricted-use RUP records, drift complaints): product, EPA registration number, field, rate, total, weather and wind, " +
      "applicator and certification, re-entry and pre-harvest intervals. Lists what a record is missing and prints a record sheet for a date range or field.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ applicator, certNumber, certExpires }" },
      add_application: { type: "object", description: "{ on (YYYY-MM-DD), time (HH:MM), product, epaReg, fieldId, crop, rate, total, acres, wind, temp, weather, restricted (true/false), applicator, certNumber, reiHours, phiDays, notes }" },
      update_application: { type: "object", description: "{ id: PA1, ...same fields }" },
      sheet: { type: "object", description: "{ from, to, fieldId } to put a printable record sheet in a draft" } } },
    edits: true,
    guide: "pesticide_records keeps spray application records (product, EPA reg., field, weather, applicator, REI/PHI) and prints a record sheet.",
    run: async (args, ctx) => {
      const P = PesticideRecords, steps = [];
      if (args.set || args.add_application || args.update_application || args.sheet) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      let added = null, drafted = null;
      const ok = (r, s) => { if (r.error) throw new Error(r.error); steps.push(s(r)); return r; };
      try {
        if (args.set) ok(P.set(caseData, args.set), () => "Updated the applicator");
        if (args.add_application) added = ok(P.addApplication(caseData, args.add_application), r => `Added ${r.application.id}`).application.id;
        if (args.update_application) { const { id, ...f } = args.update_application; ok(P.updateApplication(caseData, id, f), () => `Updated ${id}`); }
      } catch (err) { if (steps.length) saveCaseState(); return ctx.fail(err.message); }
      if (steps.length) saveCaseState();
      if (args.sheet) { drafted = draftPesticideSheet(args.sheet).title; steps.push(`Drafted "${drafted}"`); }
      const t = P.read(caseData);
      return { result: { record: t, missing: Object.fromEntries(t.applications.map(x => [x.id, P.missing(caseData, x.id)])), warnings: P.warnings(caseData), added, drafted,
        note: "Intervals, rates and required items come from the product label and the user's state; ask, never assume. Don't recommend products or rates." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
