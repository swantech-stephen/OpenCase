// Agent tool for responding to their summary judgment fact by fact (#745): same import, answers and drafts as the window.
(function () {
  AgentTools.register({
    name: "respond_summary_judgment",
    description: "Respond to the other side's motion for summary judgment: split their statement of undisputed material facts into numbered facts, " +
      "admit or deny each with a record cite, suggest support from the chronology, add our additional facts, and draft the response.",
    parameters: {
      type: "object",
      properties: {
        statement: { type: "string", description: "Their statement of undisputed facts, pasted, to add" },
        answers: { type: "array", items: { type: "object", properties: { no: { type: "number" }, answer: { type: "string", enum: ["admit", "deny", "partial", "immaterial"] }, cites: { type: "string" }, reason: { type: "string" } }, required: ["no"] } },
        additional: { type: "array", items: { type: "object", properties: { text: { type: "string" }, cites: { type: "string" } }, required: ["text"] } },
        motionServedOn: { type: "string", description: "YYYY-MM-DD" },
        draft: { type: "string", enum: ["response", "additional"], description: "Draft the response or the additional facts" }
      }
    },
    edits: true,
    subagents: true,
    guide: "For their summary judgment motion, use respond_summary_judgment to answer each numbered fact with record cites and draft the response.",
    run: async (args, ctx) => {
      const R = RespondMSJ, o = rmOpts();
      const changes = args.statement || (Array.isArray(args.answers) && args.answers.length) || (Array.isArray(args.additional) && args.additional.length) || args.motionServedOn || args.draft;
      let drafted = null, imported = null;
      if (changes) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (args.statement) { imported = R.importFacts(caseData, args.statement); if (imported.error) return ctx.fail(imported.error); }
        if (args.motionServedOn) SjDiscovery.set(caseData, { motionServedOn: args.motionServedOn });
        for (const a of args.answers || []) { const { no, ...f } = a; const r = R.setFact(caseData, no, f); if (r.error) return ctx.fail(r.error); }
        for (const a of args.additional || []) { const r = R.addAdditional(caseData, a); if (r.error) return ctx.fail(r.error); }
        if (args.draft) { drafted = draftMsjResponse(args.draft); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      const st = R.state(caseData), rv = new Map(R.review(caseData).map(r => [r.id, r]));
      return { result: { facts: st.facts.map(f => ({ ...f, status: rv.get(f.id).status, flags: rv.get(f.id).flags, support: f.answer === "admit" ? [] : R.suggestSupport(caseData, f.id, { limit: 3 }) })),
        additional: st.additional, counts: R.counts(caseData), gaps: R.gaps(caseData), imported, drafted, warnings: R.warnings(caseData, o), note: "This is information, not legal advice." },
        step: { text: drafted ? `Drafted ${drafted.title}` : imported ? `Added ${imported.added} of their facts` : "Reviewed the summary judgment response" } };
    }
  });
})();
