// Agent tool for the work hours clock (#1175), the same as Work hours clock in the menu
(function () {
  AgentTools.register({
    name: "work_hours",
    description: "Work hours clock and time log: the clock-in, break and clock-out punches from the Work hours phone app or typed shifts. " +
      "Totals the hours worked for a date range by day and by week, lists the weeks over the person's threshold (for example 40 hours, overtime) " +
      "and gaps such as a missing clock-out, adds a shift, drafts a printable time sheet, and copies the weekly hours into unpaid wages.",
    parameters: { type: "object", properties: {
      from: { type: "string", description: "YYYY-MM-DD, first day to count" },
      to: { type: "string", description: "YYYY-MM-DD, last day to count" },
      settings: { type: "object", description: "{ threshold: hours in a week to flag, weekStart: Sunday|Monday|…, employer }" },
      add_shift: { type: "object", description: "{ day: YYYY-MM-DD, start: HH:MM, end: HH:MM, breakMinutes, job }" },
      draft_sheet: { type: "boolean", description: "Draft the time sheet for the range" },
      to_wage_claim: { type: "boolean", description: "Copy the weekly hours into unpaid wages (keeps what was paid there)" } } },
    edits: true,
    guide: "work_hours totals the time log (Work hours phone app punches) by day and week, flags weeks over the threshold, drafts a time sheet and feeds unpaid_wages.",
    run: async (args, ctx) => {
      const steps = [], range = { from: args.from || "", to: args.to || "" };
      if (args.settings || args.add_shift || args.draft_sheet || args.to_wage_claim) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.settings) { const r = WorkClock.set(caseData, args.settings); if (r.error) return ctx.fail(r.error); steps.push("Updated the time log settings"); }
      if (args.add_shift) { const r = WorkClock.addShift(caseData, args.add_shift); if (r.error) return ctx.fail(r.error); steps.push(`Added a shift on ${args.add_shift.day}`); }
      if (args.settings || args.add_shift) saveCaseState();
      let drafted = null, copied = null;
      if (args.draft_sheet) { const r = draftTimeSheet(range); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      if (args.to_wage_claim) { copied = timeLogToWageClaim(range).weeks; steps.push(`Copied ${copied.length} week(s) to unpaid wages`); }
      const l = WorkClock.log(caseData, range);
      return { result: { threshold: l.threshold, weekStartsOn: WorkClock.DAYS[l.weekStart], totalHours: l.total, days: l.days.length,
          weeks: l.weeks.map(w => ({ weekOf: w.weekOf, days: w.days, hours: w.hours, over: w.over })), overWeeks: l.overWeeks.map(w => w.weekOf),
          gaps: l.problems.map(p => p.text), fromPhone: l.shifts.reduce((n, s) => n + s.punches.filter(p => p.source === "phone").length, 0), drafted, copied },
        step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
