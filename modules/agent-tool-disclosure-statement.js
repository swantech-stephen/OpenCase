// Agent tool for the disclosure statement (#694): the same review, warnings and draft as the window.
(function () {
  AgentTools.register({
    name: "disclosure_statement",
    description: "Corporate disclosure statement (Fed. R. Civ. P. 7.1): who must file (business parties; every party in a diversity case), whether the other side's is on file, " +
      "our parent corporations, 10% owners, LLC members and citizenship, and the draft of ours.",
    parameters: {
      type: "object",
      properties: {
        diversity: { type: "boolean" }, entity: { type: "string", enum: Object.keys(DisclosureStatement.ENTITIES) }, citizenship: { type: "string" },
        parents: { type: "array", items: { type: "string" } }, owners: { type: "array", items: { type: "string" } },
        members: { type: "array", items: { type: "object", properties: { name: { type: "string" }, citizenship: { type: "string" } } } },
        filedOn: { type: "string", description: "YYYY-MM-DD" }, theirFiled: { type: "object", properties: { name: { type: "string" }, on: { type: "string" } } }, draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "For a Rule 7.1 corporate disclosure statement (ours or whether theirs is filed), use disclosure_statement.",
    run: async (args, ctx) => {
      const fields = Object.fromEntries(Object.keys(args).filter(k => k !== "draft" && args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        DisclosureStatement.set(caseData, fields);
        if (args.draft) { drafted = draftDisclosureStatement(); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      const o = dsOpts();
      return { result: { ...DisclosureStatement.state(caseData), review: DisclosureStatement.review(caseData, o), warnings: DisclosureStatement.warnings(caseData, o), drafted,
        note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? "Drafted the disclosure statement" : "Checked disclosure statements" } };
    }
  });
})();
