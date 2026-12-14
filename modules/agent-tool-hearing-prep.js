// Agent tool: prepare_hearing. What Motions & trial → Hearing prep does (open-hearing-prep.js): for a hearing on the
// court calendar, the argument, the judge's likely questions with answers, and the exhibits to have open, saved with
// the case for the user to print.
(function () {
  AgentTools.register({
    name: "prepare_hearing",
    description: "Builds hearing prep cards for a hearing on the court calendar: a one-page argument, the questions the judge is most likely to ask " +
      "with prepared answers, and the exhibits to have open, from the motion, the record and the judge research. Saves them with the case " +
      "(Motions & trial → Hearing prep prints them). Without a hearing named, the next one is used.",
    parameters: {
      type: "object",
      properties: {
        hearing: { type: "string", description: "Words from the hearing's title or its date (YYYY-MM-DD). The next hearing when left out." },
        draft: { type: "string", description: "Words from the title of the draft motion it's about. Picked from the hearing's title when left out." }
      }
    },
    edits: true,
    guide: "prepare_hearing builds and saves hearing prep cards; tell the user the main points and that Motions & trial → Hearing prep prints them.",
    run: async (args, ctx) => {
      const list = HearingPrep.hearings(caseData, { today: DiscoveryResponse.todayIso() });
      if (!list.length) return ctx.fail("No hearings on the court calendar from today on. Add the hearing first.");
      const want = String(args.hearing || "").trim().toLowerCase();
      const hearing = want ? list.find(h => h.date === want || h.title.toLowerCase().includes(want)) : list[0];
      if (!hearing) return ctx.fail(`No hearing matches "${args.hearing}". Hearings: ${list.map(h => `${h.date} ${h.title}`).join("; ")}`);
      let draftId = null;
      if (args.draft) {
        const d = (caseData.drafts || []).find(x => String(x.title || "").toLowerCase().includes(String(args.draft).toLowerCase()));
        if (!d) return ctx.fail(`No draft titled like "${args.draft}".`);
        draftId = d.id;
      }
      const claim = ctx.claimEdit();
      if (claim && claim.error) return ctx.fail(claim.error);
      const out = await buildHearingCards(hearing, { draftId, outside: ctx.inPool });
      return {
        result: { hearing: `${hearing.date} ${hearing.title}`, motion: out.motionTitle || "(none)", ...out.cards },
        step: { text: `Hearing prep cards for ${hearing.title} (${hearing.date}): ${out.cards.argument.points.length} points, ${out.cards.questions.length} questions, ${out.cards.exhibits.length} exhibits` }
      };
    }
  });
})();
