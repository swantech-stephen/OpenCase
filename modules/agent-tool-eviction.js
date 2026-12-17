// Agent tool for eviction defense (#697): the same record, deadlines, warnings and answer as the Being evicted window.
(function () {
  AgentTools.register({
    name: "eviction_defense",
    description: "Defend an eviction or dispossessory case from a landlord or tenant: when the eviction papers arrived, the reason (unpaid rent, lease ended, lease violation), " +
      "the rent claimed, defenses (no demand, rent paid or refused, repairs, retaliation, discrimination, 30-day notice), the hearing, the judgment and appeal. " +
      "Shows the answer and appeal deadlines and drafts the tenant's answer.",
    parameters: {
      type: "object",
      properties: {
        papersOn: { type: "string", description: "YYYY-MM-DD the eviction papers arrived" }, delivery: { type: "string", enum: Object.keys(Eviction.SERVED), description: "How the papers were delivered" },
        reason: { type: "string", enum: Object.keys(Eviction.REASONS) }, rentClaimed: { type: "string", description: "Dollars, e.g. \"$1,250\"" },
        defenses: { type: "array", items: { type: "string", enum: Object.keys(Eviction.DEFENSES) }, description: "Replaces the list of defenses" },
        otherDefense: { type: "string" }, facts: { type: "string", description: "Short facts supporting the defenses" },
        answeredOn: { type: "string", description: "YYYY-MM-DD" }, hearingOn: { type: "string", description: "YYYY-MM-DD" },
        judgmentOn: { type: "string", description: "YYYY-MM-DD" }, judgmentFor: { type: "string", enum: ["", "landlord", "tenant"] },
        appealedOn: { type: "string", description: "YYYY-MM-DD" }, draft: { type: "boolean", description: "Draft the answer" }
      }
    },
    edits: true,
    subagents: true,
    guide: "When someone is being evicted or served with a dispossessory, use eviction_defense; the answer deadline is days away.",
    run: async (args, ctx) => {
      const keys = ["reason", "rentClaimed", "defenses", "otherDefense", "facts", "answeredOn", "hearingOn", "judgmentOn", "judgmentFor", "appealedOn"];
      const fields = Object.fromEntries(keys.filter(k => args[k] != null).map(k => [k, args[k]]));
      if (args.papersOn != null) fields.servedOn = args.papersOn;
      if (args.delivery != null) fields.served = args.delivery;
      let drafted = null;
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (Object.keys(fields).length) Eviction.set(caseData, fields);
        if (args.draft) drafted = draftEvictionAnswer();
        saveCaseState();
      }
      const o = evOpts();
      return { result: { ...Eviction.state(caseData), answerDue: Eviction.answerDue(caseData, o), appealDue: Eviction.appealDue(caseData, o), warnings: Eviction.warnings(caseData, o), drafted,
        note: "Check your state's law and the summons. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? "Drafted the answer to the eviction" : "Checked the eviction case" } };
    }
  });
})();
