// Agent tool for asking to join a case (#684): the same fields, warnings and motion as the window.
(function () {
  AgentTools.register({
    name: "intervene",
    description: "Ask to join a case from outside: a motion to intervene, as of right (an interest the case may harm that no party protects) or by permission (a shared question). " +
      "Records who is asking, the interest, harm, inadequate representation, common question, timing and the proposed pleading, warns about gaps and lateness, and drafts the motion.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["right", "permission", "both"] }, movant: { type: "string" }, interest: { type: "string" },
        impairment: { type: "string" }, inadequacy: { type: "string" }, common: { type: "string" }, pleading: { type: "string" },
        learnedOn: { type: "string", description: "YYYY-MM-DD" }, filedOn: { type: "string", description: "YYYY-MM-DD" },
        stage: { type: "string", enum: Intervene.STAGES }, draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "For a non-party asking to join (intervene in) a case, use intervene.",
    run: async (args, ctx) => {
      const fields = Object.fromEntries(Object.keys(args).filter(k => k !== "draft" && args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        Intervene.set(caseData, fields);
        if (args.draft) { drafted = draftIntervention(); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      return { result: { ...Intervene.state(caseData), warnings: Intervene.warnings(caseData, { law: ivLaw() }), drafted,
        note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? "Drafted the motion to intervene" : "Checked asking to join the case" } };
    }
  });
})();
