// Agent tool for the court day kit (#506), the same as the Court day kit window.
(function () {
  AgentTools.register({
    name: "court_day_kit",
    description: "The court day kit for the next hearing or trial (or the one on or after a date): where to go and when to arrive, what to bring (copies of the motion, response and exhibits), what usually happens and how to act in the courtroom. General information.",
    parameters: { type: "object", properties: { date: { type: "string", description: "YYYY-MM-DD; the next hearing on or after this date. Leave out for the soonest." } } },
    edits: false,
    guide: "court_day_kit gives the checklist for the next hearing or trial: place, arrival, what to bring, what happens.",
    run: async (args, ctx) => {
      const k = courtDayKitFor(args.date || "");
      if (!k) return ctx.fail("No hearings or trial dates on the court calendar from today on.");
      return { result: { hearing: { date: k.hearing.date, time: k.hearing.time, title: k.hearing.title }, kind: k.kind, days_left: k.daysLeft, where: k.where, bring: k.bring, what_happens: k.happens, in_the_courtroom: k.manners, before_you_go: k.check },
        step: { text: `Court day kit: ${k.hearing.title}` } };
    }
  });

  // The same as Court day's Send to my phone button (#1138)
  AgentTools.register({
    name: "court_day_to_phone",
    description: "Send the next hearing (or the one on or after a date) to the Court day phone app, so it works in the courthouse with no signal: where and when, what to bring, the outline from the hearing prep cards (or the opening and closing at trial), the exhibits page by page, and common objections. The person opens the app once with signal to keep it on the phone.",
    parameters: { type: "object", properties: { date: { type: "string", description: "YYYY-MM-DD; the hearing on or after this date. Leave out for the soonest." } } },
    edits: true,
    subagents: false,
    guide: "court_day_to_phone puts a hearing on the phone for no signal (Court day app).",
    run: async (args, ctx) => {
      const h = CourtDay.next(caseData, { today: DiscoveryResponse.todayIso(), date: args.date || "" });
      if (!h) return ctx.fail("No hearings or trial dates on the court calendar from today on.");
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const out = await sendCourtDayToPhone(h.key);
      if (out.error) return ctx.fail(out.error);
      return { result: { hearing: { date: h.date, time: h.time, title: h.title }, ...out,
        next: out.phones ? "Open Court day on the phone once with signal before leaving." : "Add Court day to the phone from Phone apps, then open it once with signal." },
        step: { text: `Sent ${h.title} to the phone` } };
    }
  });
})();
