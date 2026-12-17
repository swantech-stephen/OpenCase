// Agent tool for a stay pending appeal (#683): the same dates, bond estimate, warnings and motion as the window.
(function () {
  AgentTools.register({
    name: "stay_pending_appeal",
    description: "Hold off collection of a money judgment during an appeal: when the automatic pause ends, a supersedeas bond estimate (judgment, interest, costs), " +
      "Georgia's pay-the-costs stay, and drafts a motion to stay (with a bond, other security, or none) or, for the winner, a motion to require a bond.",
    parameters: {
      type: "object",
      properties: {
        side: { type: "string", enum: ["debtor", "creditor"] }, judgmentOn: { type: "string" },
        amount: { type: "string", description: "Dollars, e.g. \"12,500.00\"" }, costs: { type: "string", description: "Dollars" },
        rate: { type: "number" }, months: { type: "number" }, security: { type: "string", enum: ["bond", "none", "other"] },
        reasons: { type: "array", items: { type: "string" } }, costsPaidOn: { type: "string" }, movedOn: { type: "string" }, bondPostedOn: { type: "string" },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "For stopping collection during an appeal (stay of execution, supersedeas bond), use stay_pending_appeal.",
    run: async (args, ctx) => {
      const keys = ["side", "judgmentOn", "amount", "costs", "rate", "months", "security", "reasons", "costsPaidOn", "movedOn", "bondPostedOn"];
      const fields = Object.fromEntries(keys.filter(k => args[k] != null).map(k => [k, ["amount", "costs"].includes(k) ? String(args[k]) : args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        StayAppeal.set(caseData, fields);
        if (args.draft) { drafted = draftStayMotion(); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      const law = saLaw(), b = StayAppeal.bondEstimate(caseData);
      return { result: { ...StayAppeal.state(caseData), autoStayEnds: StayAppeal.autoStayEnds(caseData, { law }),
        bond: { judgment: StayAppeal.money(b.amount), interest: StayAppeal.money(b.interest), costs: StayAppeal.money(b.costs), total: StayAppeal.money(b.total) },
        warnings: StayAppeal.warnings(caseData, { law }), drafted, note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted the ${drafted.title.toLowerCase()}` : "Checked the stay during appeal" } };
    }
  });
})();
