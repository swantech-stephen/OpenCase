// Agent tool for the verdict form builder (#695): the same settings, questions, warnings and draft as the window.
(function () {
  AgentTools.register({
    name: "verdict_form",
    description: "Build the proposed jury verdict form from the claims, elements and damages: general, general with written questions, or special verdict (a question per element); " +
      "damages per claim or in total; fault percentages; the punitive-damages finding. Returns the questions and warnings, and drafts the form.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: Object.keys(VerdictForm.KINDS) }, damagesBy: { type: "string", enum: Object.keys(VerdictForm.DAMAGES_BY) },
        fault: { type: "boolean" }, faultParties: { type: "array", items: { type: "string" } }, punitive: { type: "boolean" }, counterclaims: { type: "boolean" },
        keyFacts: { type: "array", items: { type: "string" } }, draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "For the proposed jury verdict form, use verdict_form.",
    run: async (args, ctx) => {
      const fields = Object.fromEntries(Object.keys(args).filter(k => k !== "draft" && args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        VerdictForm.set(caseData, fields);
        if (args.draft) { drafted = draftVerdictForm(); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      return { result: { settings: VerdictForm.state(caseData), questions: VerdictForm.build(caseData, { names: vfNames() }), warnings: VerdictForm.warnings(caseData), drafted,
        note: "Check your court's pattern forms and rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? "Drafted the verdict form" : "Built the verdict form questions" } };
    }
  });
})();
