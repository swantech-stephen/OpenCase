// Agent tool for unpaid wages and overtime (#781), the same as Unpaid wages in the menu
(function () {
  AgentTools.register({
    name: "unpaid_wages",
    description: "Unpaid wages, unpaid overtime or paid below minimum wage: log hours worked and pay week by week, work out overtime over 40 hours at time and a half and the total owed, check the 2 or 3 year time limit, add it to damages and draft a demand letter to the employer.",
    parameters: { type: "object", properties: {
      employer: { type: "string" }, rate: { type: "string", description: "Hourly rate, e.g. 15.50" }, stateMinimum: { type: "string" },
      filedOn: { type: "string" }, willful: { type: "boolean" },
      weeks: { type: "array", items: { type: "object", properties: { weekOf: { type: "string", description: "YYYY-MM-DD the week started" }, hours: { type: "number" }, paid: { type: "string" }, rate: { type: "string" } } } },
      addToDamages: { type: "boolean" }, draft: { type: "boolean", description: "Draft the demand letter" } } },
    edits: true,
    rules: ["US"],
    guide: "unpaid_wages logs weeks of hours and pay, totals unpaid wages and overtime, and drafts a demand letter.",
    run: async (args, ctx) => {
      const fields = ["employer", "rate", "stateMinimum", "filedOn", "willful"].filter(k => args[k] !== undefined);
      const weeks = Array.isArray(args.weeks) ? args.weeks : [];
      if (fields.length || weeks.length || args.addToDamages || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (fields.length) { const r = WageClaim.set(caseData, Object.fromEntries(fields.map(k => [k, args[k]]))); if (r.error) return ctx.fail(r.error); }
      const errors = [];
      weeks.forEach(w => { const r = WageClaim.addWeek(caseData, w); if (r.error) errors.push(`${w.weekOf || "?"}: ${r.error}`); });
      if (args.addToDamages) syncWageDamages();
      if (fields.length || weeks.length || args.addToDamages) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftWageDemand(); if (r.error) return ctx.fail(r.error); drafted = r.title; }
      const t = WageClaim.totals(caseData);
      return { result: { totals: { ...t, unpaidText: WageClaim.money(t.unpaid) }, weeks: WageClaim.weeks(caseData), warnings: WageClaim.warnings(caseData), records: WageClaim.RECORDS, errors, drafted },
        step: drafted ? { text: `Drafted "${drafted}"` } : weeks.length ? { text: `Logged ${weeks.length - errors.length} week${weeks.length - errors.length === 1 ? "" : "s"} of pay` } : fields.length ? { text: "Updated the wage claim" } : undefined };
    }
  });
})();
