// Agent tool for employee hours and pay records, the same as Records → Hours and pay records (#1100)
(function () {
  AgentTools.register({
    name: "payroll_records",
    description: "An employer's hours and pay records for workers or employees (small business, farm, household): timesheets, hours worked each day, pay rate, pay periods with gross, deductions and pay stubs, I-9 and W-4. " +
      "Flags weeks over 40 hours and pay below hours × rate, and prints one worker's record for a wage claim or audit.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ employer }" },
      add_worker: { type: "object", description: "{ name, role, payType: hourly|salary|piece|other, rate (dollars), startOn, endOn, i9 (true/false), w4 (true/false) }" },
      update_worker: { type: "object", description: "{ id: W1, ...same fields }" },
      add_time: { type: "object", description: "{ worker: W1, on (YYYY-MM-DD), hours, notes }" },
      add_period: { type: "object", description: "{ worker: W1, from, to, gross (dollars), deductions (dollars), paidOn, stub (true/false) }" },
      update_period: { type: "object", description: "{ id: PP1, ...same fields }" },
      record: { type: "object", description: "{ worker: W1, from, to } to put one worker's printable record in a draft" } } },
    edits: true,
    guide: "payroll_records keeps workers' hours and pay periods, flags over-40 weeks and short pay, and prints a worker's record.",
    run: async (args, ctx) => {
      const P = PayrollRecords, steps = [];
      if (["set", "add_worker", "update_worker", "add_time", "add_period", "update_period", "record"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      let added = null, drafted = null;
      const ok = (r, s) => { if (r.error) throw new Error(r.error); steps.push(s(r)); return r; };
      try {
        if (args.set) ok(P.set(caseData, args.set), () => "Updated the employer");
        if (args.add_worker) added = ok(P.addWorker(caseData, args.add_worker), r => `Added worker ${r.worker.id}`).worker.id;
        if (args.update_worker) { const { id, ...f } = args.update_worker; ok(P.updateWorker(caseData, id, f), () => `Updated ${id}`); }
        if (args.add_time) { const { worker, ...f } = args.add_time; ok(P.addTime(caseData, worker || added, f), r => `Added hours ${r.time.id}`); }
        if (args.add_period) { const { worker, ...f } = args.add_period; ok(P.addPeriod(caseData, worker || added, f), r => `Added pay period ${r.period.id}`); }
        if (args.update_period) { const { id, ...f } = args.update_period; ok(P.updatePeriod(caseData, id, f), () => `Updated ${id}`); }
      } catch (err) { if (steps.length) saveCaseState(); return ctx.fail(err.message); }
      if (steps.length) saveCaseState();
      if (args.record) { const { worker, ...o } = args.record; const r = draftPayrollRecord(worker || added, o); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: P.read(caseData), analysis: P.analysis(caseData), warnings: P.warnings(caseData), added, drafted, note: "Records only. Don't compute taxes or say what overtime is owed; point to the flags. Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
