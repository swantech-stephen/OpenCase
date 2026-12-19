// Agent tool for the rule of witnesses (#740): same statuses, violations, script and draft as the window.
(function () {
  AgentTools.register({
    name: "sequester_witnesses",
    description: "Exclude or sequester witnesses from the courtroom so they can't hear each other testify (the rule of witnesses, FRE 615, O.C.G.A. § 24-6-615): who must wait outside, " +
      "who may stay (party, company representative, essential expert), the script to invoke the rule, what to tell our witnesses, a log of violations, and a written request.",
    parameters: {
      type: "object",
      properties: {
        people: { type: "array", items: { type: "object", properties: { id: { type: "string", description: "Person id from People" }, status: { type: "string", enum: Object.keys(RuleOfWitnesses.STATUS) }, reason: { type: "string" }, toldOn: { type: "string" } }, required: ["id"] } },
        invokedBy: { type: "string", enum: ["", "us", "them"] }, invokedOn: { type: "string", description: "YYYY-MM-DD" },
        addViolations: { type: "array", items: { type: "object", properties: { who: { type: "string" }, what: { type: "string" }, on: { type: "string" }, action: { type: "string", enum: Object.keys(RuleOfWitnesses.ACTIONS) } }, required: ["what"] } },
        draft: { type: "boolean", description: "Draft the written request" }
      }
    },
    edits: true,
    subagents: true,
    guide: "Before trial testimony starts, use sequester_witnesses to sort witnesses into excluded and exempt and get the script to invoke the rule.",
    run: async (args, ctx) => {
      const R = RuleOfWitnesses, o = lawPartyNameOpts();
      const ppl = Array.isArray(args.people) ? args.people : [], vs = Array.isArray(args.addViolations) ? args.addViolations : [];
      const fields = Object.fromEntries(["invokedBy", "invokedOn"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (ppl.length || vs.length || Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        for (const p of ppl) { const { id, ...f } = p; const r = R.setPerson(caseData, id, f); if (r.error) return ctx.fail(r.error); }
        for (const v of vs) { const r = R.addViolation(caseData, v); if (r.error) return ctx.fail(r.error); }
        R.set(caseData, fields);
        if (args.draft) drafted = draftRuleOfWitnesses();
        saveCaseState();
      }
      return { result: { ...R.state(caseData), script: R.scriptText(caseData, o), tellWitnesses: R.instructionText(caseData), warnings: R.warnings(caseData, o), drafted, note: "This is information, not legal advice." },
        step: { text: drafted ? `Drafted: ${drafted.title}` : "Checked the rule of witnesses" } };
    }
  });
})();
