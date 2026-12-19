// Agent tool for objections to a magistrate judge's report and recommendation (#709): same record, deadlines and draft.
(function () {
  AgentTools.register({
    name: "magistrate_objections",
    description: "Objections to a federal magistrate judge's report and recommendation (R&R): the date and way it was served, what it recommends, each finding to object to with " +
      "the reason and record cites, the 14-day objection deadline and the response to their objections, consent to the magistrate judge, and the drafted objections.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "What the report decides, e.g. Defendant's motion to dismiss" }, servedOn: { type: "string", description: "YYYY-MM-DD" },
        method: { type: "string", enum: Object.keys(MagistrateObjections.METHODS) }, recommends: { type: "string", enum: Object.keys(MagistrateObjections.RECOMMENDS) },
        addFindings: { type: "array", items: { type: "object", properties: { text: { type: "string" }, object: { type: "boolean" }, why: { type: "string" }, cites: { type: "string" } }, required: ["text"] } },
        objectionsFiledOn: { type: "string", description: "YYYY-MM-DD" }, theirObjectionsServedOn: { type: "string", description: "YYYY-MM-DD" }, responseFiledOn: { type: "string", description: "YYYY-MM-DD" },
        consent: { type: "string", enum: Object.keys(MagistrateObjections.CONSENT) }, draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "When a magistrate judge issues a report and recommendation, use magistrate_objections; objections are due in 14 days.",
    run: async (args, ctx) => {
      const M = MagistrateObjections;
      const fields = Object.fromEntries(["title", "servedOn", "method", "recommends", "objectionsFiledOn", "theirObjectionsServedOn", "responseFiledOn", "consent"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || (args.addFindings || []).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        M.set(caseData, fields);
        for (const f of args.addFindings || []) { const out = M.addFinding(caseData, f); if (out.error) return ctx.fail(out.error); }
        if (args.draft) drafted = draftMagistrateObjections();
        saveCaseState();
      }
      const o = lawPartyOpts();
      return { result: { ...M.state(caseData), objectionsDue: M.objectionsDue(caseData), responseDue: M.responseDue(caseData), warnings: M.warnings(caseData, o), drafted,
        note: "Check your court's local rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? "Drafted objections to the report and recommendation" : "Checked the report and recommendation" } };
    }
  });
})();
