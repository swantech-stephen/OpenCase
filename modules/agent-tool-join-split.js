// Agent tool for joining or splitting cases (#681): the same related cases, warnings and drafts as the window.
(function () {
  AgentTools.register({
    name: "consolidate_or_sever",
    description: "Join or split cases: consolidate this case with a related one, sever a misjoined party or claim, or ask for separate trials of some issues. " +
      "Records the related cases and the common questions or reasons, warns (different court, stage or judge), and drafts the motion or a notice of related case.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["consolidate", "sever", "separate"] }, target: { type: "string" },
        addRelated: { type: "array", items: { type: "object", properties: { caseNumber: { type: "string" }, court: { type: "string" }, caption: { type: "string" }, judge: { type: "string" }, stage: { type: "string" } } } },
        common: { type: "array", items: { type: "string" } }, reasons: { type: "array", items: { type: "string" } }, issues: { type: "array", items: { type: "string" } },
        draft: { type: "string", enum: ["motion", "related-notice"] }
      }
    },
    edits: true,
    subagents: true,
    guide: "For consolidating related cases, severing a party or claim, or separate trials, use consolidate_or_sever.",
    run: async (args, ctx) => {
      const fields = Object.fromEntries(["kind", "target", "common", "reasons", "issues"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || (args.addRelated || []).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        JoinSplit.set(caseData, fields);
        for (const r of args.addRelated || []) { const out = JoinSplit.addRelated(caseData, r); if (out.error) return ctx.fail(out.error); }
        if (args.draft) { drafted = draftJoinSplit({ notice: args.draft === "related-notice" }); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      const j = JoinSplit.state(caseData);
      return { result: { ...j, factors: JoinSplit.FACTORS[j.kind], warnings: JoinSplit.warnings(caseData, jsOpts()), drafted,
        note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted the ${drafted.title.toLowerCase()}` : "Checked joining or splitting the case" } };
    }
  });
})();
