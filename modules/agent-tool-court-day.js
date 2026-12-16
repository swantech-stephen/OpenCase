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
})();
