// Agent tool for asking to appeal a ruling before the case ends (#725): same route, questions, clocks and drafts as the window.
(function () {
  AgentTools.register({
    name: "interlocutory_appeal",
    description: "Appeal a ruling now, before the case ends (interlocutory appeal): an order the judge certifies for immediate review (§ 1292(b); Georgia certificate of immediate review) " +
      "or an injunction order. Weigh whether it fits, track the 10-day deadlines, and draft the motion to certify, the proposed certificate, and the petition or application.",
    parameters: {
      type: "object",
      properties: {
        rulingId: { type: "string", description: "A ruling from After a ruling" }, title: { type: "string" }, enteredOn: { type: "string", description: "YYYY-MM-DD" },
        route: { type: "string", enum: Object.keys(InterlocutoryAppeal.ROUTES) }, question: { type: "string", description: "The legal question in one sentence" },
        answers: { type: "object", properties: Object.fromEntries(InterlocutoryAppeal.QUESTIONS.map(q => [q.key, { type: "string", enum: Object.keys(InterlocutoryAppeal.ANSWERS) }])) },
        certAskedOn: { type: "string" }, certifiedOn: { type: "string" }, petitionFiledOn: { type: "string" }, outcome: { type: "string", enum: Object.keys(InterlocutoryAppeal.OUTCOMES) },
        draft: { type: "string", enum: ["cert", "petition"] }
      }
    },
    edits: true,
    subagents: true,
    guide: "To appeal an order before final judgment, use interlocutory_appeal: check the three requirements and the 10-day clocks before drafting.",
    run: async (args, ctx) => {
      const I = InterlocutoryAppeal, keys = ["rulingId", "title", "enteredOn", "route", "question", "answers", "certAskedOn", "certifiedOn", "petitionFiledOn", "outcome"];
      const fields = Object.fromEntries(keys.filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        I.set(caseData, fields);
        if (args.draft) drafted = draftInterlocutory(args.draft);
        saveCaseState();
      }
      const o = lawPartyOpts();
      return { result: { ...I.state(caseData), fit: I.fit(caseData), dates: I.dates(caseData, o), questions: I.QUESTIONS, rulings: (caseData.rulings || []).map(r => ({ id: r.id, title: r.title, kind: r.kind, enteredOn: r.enteredOn })),
        warnings: I.warnings(caseData, o), drafted, note: "Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted: ${drafted.title}` : "Checked whether the ruling can be appealed now" } };
    }
  });
})();
