// Agent tool for a motion to recuse the judge (#669): the same grounds, facts, deadline, warnings and drafts as the window.
(function () {
  AgentTools.register({
    name: "recusal_motion",
    description: "Ask the judge to step aside (recuse or disqualify): records the grounds and the facts with their sources, the deadline " +
      "(Georgia USCR 25: 5 days after learning, 10 days before the hearing), warns when the facts are only adverse rulings, and drafts the motion and affidavit.",
    parameters: {
      type: "object",
      properties: {
        judge: { type: "string" }, learnedOn: { type: "string" }, hearingOn: { type: "string" }, filedOn: { type: "string" },
        grounds: { type: "array", items: { type: "string", enum: ["financial", "relationship", "prior", "knowledge", "bias", "appearance"] } },
        addFacts: { type: "array", items: { type: "object", properties: { text: { type: "string" }, source: { type: "string" } }, required: ["text"] } },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "For asking the judge to step aside (recusal, disqualification), use recusal_motion.",
    run: async (args, ctx) => {
      const fields = Object.fromEntries(["judge", "learnedOn", "hearingOn", "filedOn", "grounds"].filter(k => args[k] != null).map(k => [k, args[k]]));
      const changes = Object.keys(fields).length || (args.addFacts || []).length || args.draft;
      let drafted = null;
      if (changes) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        Recusal.set(caseData, fields);
        for (const f of args.addFacts || []) Recusal.addFact(caseData, f.text, f.source || "");
        if (args.draft) { drafted = draftRecusal(); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      const law = lawId();
      return { result: { ...Recusal.state(caseData), dueOn: Recusal.dueOn(caseData, { law }), warnings: Recusal.warnings(caseData, { law }), drafted,
        note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? "Drafted the motion to recuse and affidavit" : "Checked the recusal motion" } };
    }
  });
})();
