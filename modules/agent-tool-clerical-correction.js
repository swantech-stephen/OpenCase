// Agent tool for fixing a clerical mistake in a judgment or order (#752): same list, checks and drafts as the window.
(function () {
  AgentTools.register({
    name: "clerical_correction",
    description: "Fix a typo or clerical mistake in a judgment or order (a wrong name, amount, date or case number): list each mistake with what it should say " +
      "and the record that shows it, flag changes that look substantive, and draft the motion and a corrected order.",
    parameters: {
      type: "object",
      properties: {
        rulingId: { type: "string", description: "Id of the order in the case's rulings" },
        title: { type: "string" }, enteredOn: { type: "string" }, appealDocketedOn: { type: "string" },
        mistakes: { type: "array", items: { type: "object", properties: { says: { type: "string" }, should: { type: "string" }, source: { type: "string" } }, required: ["says", "should"] } },
        draft: { type: "string", enum: ["motion", "order"] }
      }
    },
    edits: true,
    subagents: true,
    guide: "For a typo in a judgment or order, use clerical_correction to list the fixes and draft the motion and corrected order.",
    run: async (args, ctx) => {
      const K = ClericalCorrection, o = lawPartyOpts(), mistakes = Array.isArray(args.mistakes) ? args.mistakes : [];
      const fields = {};
      for (const k of ["rulingId", "title", "enteredOn", "appealDocketedOn"]) if (args[k] != null) fields[k] = args[k];
      let drafted = null;
      if (Object.keys(fields).length || mistakes.length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (fields.rulingId) { K.set(caseData, { rulingId: fields.rulingId }); delete fields.rulingId; }
        K.set(caseData, fields);
        for (const m of mistakes) { const r = K.addMistake(caseData, m); if (r.error) return ctx.fail(r.error); }
        if (args.draft) { drafted = draftClericalCorrection(args.draft); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      const st = K.state(caseData);
      return { result: { order: { title: st.title, enteredOn: st.enteredOn }, mistakes: K.review(caseData), rulings: (caseData.rulings || []).map(r => ({ id: r.id, title: r.title, enteredOn: r.enteredOn })), drafted, warnings: K.warnings(caseData, o), note: "This is information, not legal advice." },
        step: { text: drafted ? `Drafted ${drafted.title}` : mistakes.length ? `Listed ${mistakes.length} mistake(s)` : "Reviewed the clerical corrections" } };
    }
  });
})();
