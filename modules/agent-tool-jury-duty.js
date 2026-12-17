// Agent tool for jury duty, the same as Jury duty in the menu (#969)
(function () {
  AgentTools.register({
    name: "jury_duty",
    description: "Jury duty summons: postpone jury service to a later date, ask to be excused (medical, caregiving, financial hardship, travel, served recently, age), tell an employer, or answer a notice for missing jury duty. " +
      "Tracks the report and reply-by dates and the court's answer, and drafts the postponement or excuse request, a letter to the employer and a response to a missed-summons notice.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ court, jurorNo, reportOn, replyBy, state, request: none|postpone|excuse, reason: medical|caregiver|hardship|travel|served|age|other, preferFrom, preferTo, sentOn, answer: pending|granted|denied, answeredOn, newReportOn, missed (boolean), missedNoticeOn, hearingOn, employer, notes }" },
      draft: { type: "string", enum: ["request", "employer", "missed"] } } },
    edits: true,
    guide: "jury_duty tracks a jury summons, a postponement or excuse request and a missed-summons notice, and drafts the letters.",
    run: async (args, ctx) => {
      const J = JuryDuty, steps = [];
      if (args.set || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = J.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated jury duty"); saveCaseState(); }
      let drafted = null;
      if (args.draft) { const r = draftJuryDutyDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const t = J.read(caseData);
      return { result: { record: t, reportOn: J.serveOn(t), warnings: J.warnings(caseData), drafted, note: "Proof files are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
