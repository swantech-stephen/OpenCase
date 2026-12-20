// Agent tool for phone calls in Correspondence (#1179), from the Call notes phone app or typed in
(function () {
  AgentTools.register({
    name: "call_notes",
    description: "Phone call notes: the calls with the landlord, employer, adjuster, debt collector, a company or the other side, from the Call notes phone app " +
      "or Correspondence. Lists the calls with a person or number between dates, what was said and what they promised, the promises past due, " +
      "logs a call, and drafts a list of calls for a letter or timeline.",
    parameters: { type: "object", properties: {
      with: { type: "string", description: "A name, company or number (any part)" },
      from: { type: "string", description: "YYYY-MM-DD" },
      to: { type: "string", description: "YYYY-MM-DD" },
      add: { type: "object", description: "{ date: YYYY-MM-DD, time: HH:MM, minutes, direction: they|me, with, phone, said, promised, promisedBy: YYYY-MM-DD }" },
      draft: { type: "boolean", description: "Draft the list of calls (with, from, to)" } } },
    edits: true,
    guide: "call_notes lists phone calls (Call notes phone app) with someone, what they promised and what's past due, logs one, and drafts a call list.",
    run: async (args, ctx) => {
      const steps = [];
      if (args.add || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.add) {
        const a = args.add;
        if (!a.said && !a.promised) return ctx.fail("Say what was said on the call.");
        const e = Correspondence.add(caseData, { date: a.date || DiscoveryResponse.todayIso(), type: a.direction === "me" ? "sent" : "received", method: "Phone call", with: a.with,
          topic: `Phone call${a.with ? ` ${a.direction === "me" ? "to" : "from"} ${a.with}` : ""}`, summary: a.said, time: a.time, minutes: a.minutes, phone: a.phone, promised: a.promised, followUp: a.promised ? a.promisedBy : "" });
        saveCaseState();
        steps.push(`Logged the call of ${e.date}`);
      }
      let drafted = null;
      if (args.draft) { const r = draftCallList({ with: args.with || "", from: args.from || "", to: args.to || "" }); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const list = Correspondence.calls(caseData, { with: args.with || "", from: args.from || "", to: args.to || "" });
      return { result: {
          calls: list.slice(-60).map(e => ({ date: e.date, time: e.time || "", minutes: e.minutes || null, who: e.type === "received" ? "they called" : "I called", with: e.with, phone: e.phone || "",
            said: e.summary, promised: e.promised || "", promisedBy: e.promised ? e.followUp : "", fromPhone: e.source === "phone" })),
          promisesPastDue: Correspondence.promisesDue(caseData, DiscoveryResponse.todayIso()).map(p => ({ with: p.entry.with, promised: p.entry.promised, by: p.entry.followUp, daysLate: p.overdueDays })),
          drafted },
        step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
