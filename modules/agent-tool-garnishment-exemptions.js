// Agent tool for claiming exemptions from a garnishment (#714): same record, wage limit, deadline and draft as the window.
(function () {
  AgentTools.register({
    name: "garnishment_exemptions",
    description: "Protect money from garnishment: a garnished bank account or paycheck, where the money came from (Social Security, veterans benefits, unemployment, " +
      "child support, retirement, wages), which exemptions may apply, the federal wage limit, the claim deadline on the notice, a drafted claim of exemption with a hearing request, " +
      "and a letter asking the bank to release a frozen account's protected funds (bank levy).",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: Object.keys(GarnishmentExemptions.KINDS) }, garnishee: { type: "string", description: "Bank or employer holding the money" },
        noticeOn: { type: "string", description: "YYYY-MM-DD the notice arrived" }, claimDue: { type: "string", description: "YYYY-MM-DD claim deadline on the notice" },
        held: { type: "string", description: "Dollars held" }, weeklyPay: { type: "string", description: "Weekly take-home pay in dollars" },
        addSources: { type: "array", items: { type: "object", properties: { kind: { type: "string", enum: Object.keys(GarnishmentExemptions.SOURCES) }, amount: { type: "string" }, note: { type: "string" } }, required: ["kind"] } },
        claimFiledOn: { type: "string", description: "YYYY-MM-DD" }, hearingOn: { type: "string", description: "YYYY-MM-DD" }, draft: { type: "boolean" }, bankLetter: { type: "boolean", description: "Draft a letter to the bank asking it to release protected funds" }
      }
    },
    edits: true,
    subagents: true,
    guide: "When a bank account or paycheck is garnished, use garnishment_exemptions to list exempt sources and draft the claim before the deadline.",
    run: async (args, ctx) => {
      const G = GarnishmentExemptions;
      const map = { kind: "kind", garnishee: "garnishee", noticeOn: "servedOn", claimDue: "claimDue", held: "held", weeklyPay: "weeklyPay", claimFiledOn: "claimFiledOn", hearingOn: "hearingOn" };
      const fields = Object.fromEntries(Object.entries(map).filter(([a]) => args[a] != null).map(([a, k]) => [k, args[a]]));
      let drafted = null;
      if (Object.keys(fields).length || (args.addSources || []).length || args.draft || args.bankLetter) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        G.set(caseData, fields);
        for (const s of args.addSources || []) { const out = G.addSource(caseData, s); if (out.error) return ctx.fail(out.error); }
        if (args.draft) drafted = draftGarnishmentClaim();
        if (args.bankLetter) drafted = { ...(drafted || {}), letter: draftGarnishmentBankLetter().title };
        saveCaseState();
      }
      const v = G.state(caseData);
      return { result: { ...v, wageLimit: v.weeklyPay ? G.wageLimit(v.weeklyPay) : null, warnings: G.warnings(caseData, geOpts()), drafted,
        note: "Amounts are in cents. Check your court's forms and local rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? (drafted.title ? "Drafted a claim of exemption from garnishment" : "Drafted a letter to the bank about garnished funds") : "Checked the garnishment exemptions" } };
    }
  });
})();
