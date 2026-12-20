// Agent tool for Care visits (#1236), the same as the Care visits window: read the record of care next to the bills,
// and log a visit.
(function () {
  AgentTools.register({
    name: "care_visits",
    description: "The record of care (doctor, therapy and medical appointments) after an injury or in a disability or workers' comp matter: every visit, what was done, the next appointment, out-of-pocket paid and miles, matched with Medical bills and EOBs to list visits with no bill, bills with no visit and EOBs with no bill. 'add' logs a visit.",
    parameters: { type: "object", properties: {
      action: { type: "string", enum: ["read", "add"] },
      on: { type: "string", description: "add: the visit's day, YYYY-MM-DD" },
      provider: { type: "string", description: "add: the doctor, clinic or hospital" },
      kind: { type: "string", enum: Object.keys(CareVisits.KINDS) },
      what: { type: "string", description: "add: what was done, in the person's words" },
      next_on: { type: "string", description: "add: the next appointment, YYYY-MM-DD" },
      next_time: { type: "string", description: "add: HH:MM" },
      paid: { type: "string", description: "add: dollars paid out of pocket" },
      miles: { type: "number" }
    }, required: ["action"] },
    edits: true,
    guide: "care_visits reads the record of care (medical visits) against the bills, or logs a visit (action add).",
    run: async (args, ctx) => {
      if (args.action === "add") {
        { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
        const r = addCareVisit({ on: args.on, provider: args.provider, kind: args.kind, what: args.what, nextOn: args.next_on, nextTime: args.next_time, paid: args.paid, miles: args.miles });
        if (r.error) return ctx.fail(r.error);
        return { result: { visit: r.visit, calendar: r.calendar }, step: { text: `Logged a visit with ${r.visit.provider} on ${r.visit.on}` } };
      }
      const m = CareVisits.matchBills(caseData);
      return { result: { summary: CareVisits.summary(caseData), timeline: CareVisits.timelineText(caseData, { labelOf: u => journalExhibitLabel(u) || u }).slice(0, 12000),
        noBill: m.noBill.map(r => ({ id: r.visit.id, on: r.visit.on, provider: r.visit.provider, days: r.age })), billNoVisit: m.billNoVisit.map(b => ({ id: b.id, provider: b.provider, serviceOn: b.serviceOn })),
        eobNoBill: m.eobNoBill.map(r => ({ id: r.id, provider: r.provider })), upcoming: CareVisits.upcoming(caseData) },
        step: { text: `Read the record of care (${m.rows.length} visit${m.rows.length === 1 ? "" : "s"})` } };
    }
  });
})();
