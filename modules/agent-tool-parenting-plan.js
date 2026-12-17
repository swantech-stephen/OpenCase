// Agent tool for a parenting plan (#792), the same as Parenting plan in the menu
(function () {
  AgentTools.register({
    name: "parenting_plan",
    description: "Custody and parenting time: the children, a regular schedule (every other weekend, 2-2-3, 2-2-5-5, week on week off, custom), holidays, who decides about school and health care, overnights for each parent, a log of missed or late exchanges, and drafts of a proposed parenting plan or the parenting time log.",
    parameters: { type: "object", properties: {
      pattern: { type: "string", enum: Object.keys(ParentingPlan.PATTERNS) }, custom: { type: "string", description: "For a custom schedule: one cycle of overnights as A and B" },
      startsOn: { type: "string" }, first: { type: "string", enum: ["us", "them"], description: "Who has the first turn (A)" },
      exchangeTime: { type: "string" }, exchangePlace: { type: "string" }, transport: { type: "string" }, communication: { type: "string" },
      decisions: { type: "object", description: "{ education|health|religion|activities: joint|us|them }" },
      child: { type: "object", description: "{ name (initials), born }" },
      holiday: { type: "object", description: "{ name, on: MM-DD, nights, rule: even|odd|every, to: us|them }" },
      exchange: { type: "object", description: "Log one: { on, who: us|them (whose time), outcome: happened|late|missed|changed, minutesLate, note }" },
      calendarFrom: { type: "string", description: "Show 28 nights from this date" },
      draft: { type: "string", enum: ["plan", "log"] } } },
    edits: true,
    guide: "parenting_plan keeps a custody schedule, counts overnights, logs missed or late exchanges, and drafts a proposed parenting plan or log.",
    run: async (args, ctx) => {
      const fields = ["pattern", "custom", "startsOn", "first", "exchangeTime", "exchangePlace", "transport", "communication", "decisions"].filter(k => args[k] !== undefined);
      const edits = fields.length || args.child || args.holiday || args.exchange || args.draft;
      if (edits) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const steps = [];
      if (fields.length) { const r = ParentingPlan.set(caseData, Object.fromEntries(fields.map(k => [k, args[k]]))); if (r.error) return ctx.fail(r.error); steps.push("Updated the schedule"); }
      if (args.child) { const r = ParentingPlan.addChild(caseData, args.child); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.child.name}`); }
      if (args.holiday) { const r = ParentingPlan.addHoliday(caseData, args.holiday); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.holiday.name}`); }
      if (args.exchange) { const r = ParentingPlan.logExchange(caseData, args.exchange); if (r.error) return ctx.fail(r.error); steps.push("Logged the exchange"); }
      if (fields.length || args.child || args.holiday || args.exchange) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftParentingPlan(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const plan = ParentingPlan.read(caseData);
      return { result: { plan: { ...plan, log: plan.log.slice(-20) }, overnights: ParentingPlan.overnights(caseData), log: ParentingPlan.logSummary(caseData),
          calendar: args.calendarFrom ? ParentingPlan.calendar(caseData, args.calendarFrom, 28) : undefined, warnings: ParentingPlan.warnings(caseData), drafted },
        step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
