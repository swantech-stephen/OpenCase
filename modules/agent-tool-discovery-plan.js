// Agent tool: discovery_plan. What Discovery → Discovery plan (Rule 26(f)) does (open-discovery-plan.js): set the
// conference, see the proposed dates and subjects of discovery, draft the report, log the conference, and put the
// dates on the calendar once the court has entered them.
(function () {
  AgentTools.register({
    name: "discovery_plan",
    description: "The discovery plan and Rule 26(f) report: the conference, proposed dates counted from it (initial disclosures, experts, close of discovery, dispositive motions), " +
      "subjects of discovery from the proof chart, ESI and privilege. Can set the conference, draft the report, log the conference in correspondence, and add the dates to the calendar once the court enters its order.",
    parameters: {
      type: "object",
      properties: {
        conference: { type: "string", description: "The date the parties conferred, YYYY-MM-DD." },
        with: { type: "string", description: "Who we conferred with." },
        months: { type: "number", description: "Months of discovery to propose (default 6)." },
        draft: { type: "boolean", description: "Draft the report into the drafts list." },
        log_conference: { type: "boolean", description: "Log the conference in correspondence." },
        to_calendar: { type: "boolean", description: "Only when the user says the court entered the dates: add them to the calendar." }
      }
    },
    edits: true,
    subagents: true,
    guide: "discovery_plan shows or drafts the Rule 26(f) report; add dates to the calendar only once the user says the court entered them.",
    run: async (args, ctx) => {
      const changes = ["conference", "with", "months"].some(k => args[k] != null) || args.draft || args.log_conference || args.to_calendar;
      if (changes) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      DiscoveryPlan.set(caseData, { conference: args.conference, with: args.with, months: args.months });
      const logged = args.log_conference ? DiscoveryPlan.logConference(caseData) : null;
      if (args.log_conference && !logged) return ctx.fail("Set the conference date first.");
      const added = args.to_calendar ? DiscoveryPlan.toCalendar(caseData) : 0;
      const draft = args.draft ? draftDiscoveryPlan() : null;
      if (changes) saveCaseState();
      const p = DiscoveryPlan.plan(caseData);
      return {
        result: { federal: DiscoveryPlan.federal(caseData), conference: p.conference || "", with: p.with || "", dates: DiscoveryPlan.dates(caseData).map(d => ({ what: d.label, date: d.date, rule: d.rule })),
          subjects: DiscoveryPlan.needs(caseData).map(n => `${n.element} (${n.count})`), missing: DiscoveryPlan.missing(caseData),
          ...(draft ? { draft: draft.title } : {}), ...(logged ? { logged: true } : {}), ...(args.to_calendar ? { addedToCalendar: added } : {}) },
        step: { text: `Discovery plan${draft ? ": report drafted" : ""}${logged ? ", conference logged" : ""}${added ? `, ${added} dates on the calendar` : ""}` }
      };
    }
  });
})();
