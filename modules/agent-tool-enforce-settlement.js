// Agent tool for enforcing a settlement (#690): the same fields, warnings and drafts as the window.
(function () {
  AgentTools.register({
    name: "enforce_settlement",
    description: "Enforce a settlement the other side won't honor (didn't pay, paid part, won't sign or dismiss). Records how it was agreed, the terms, amount and payments, " +
      "whether the case was dismissed, and what to ask for; warns (spoken deal, dismissal without retained jurisdiction, not yet due, no demand sent); drafts a demand letter or the motion to enforce.",
    parameters: {
      type: "object",
      properties: {
        how: { type: "string", enum: Object.keys(EnforceSettlement.HOW) }, dismissed: { type: "string", enum: Object.keys(EnforceSettlement.DISMISSED) },
        ask: { type: "string", enum: Object.keys(EnforceSettlement.ASK) }, terms: { type: "string" }, breach: { type: "string" },
        amount: { type: "string", description: "Dollars, e.g. \"$5,000\"" }, paid: { type: "string", description: "Dollars paid so far" },
        agreedOn: { type: "string", description: "YYYY-MM-DD" }, dueOn: { type: "string", description: "YYYY-MM-DD" },
        demandSentOn: { type: "string", description: "YYYY-MM-DD" }, dismissedOn: { type: "string", description: "YYYY-MM-DD" },
        fromAgreement: { type: "boolean", description: "Fill blanks from the settlement agreement" },
        draft: { type: "string", enum: ["demand-letter", "motion"] }
      }
    },
    edits: true,
    subagents: true,
    guide: "When the other side won't honor a settlement, use enforce_settlement.",
    run: async (args, ctx) => {
      const fields = Object.fromEntries(Object.keys(args).filter(k => !["draft", "fromAgreement"].includes(k) && args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || args.fromAgreement || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (args.fromAgreement) EnforceSettlement.fromAgreement(caseData);
        EnforceSettlement.set(caseData, fields);
        if (args.draft) { drafted = draftEnforceSettlement({ letter: args.draft === "demand-letter" }); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      const v = EnforceSettlement.state(caseData);
      return { result: { ...v, amount: EnforceSettlement.money(v.amount), paid: EnforceSettlement.money(v.paid), unpaid: EnforceSettlement.money(EnforceSettlement.unpaid(v)),
        warnings: EnforceSettlement.warnings(caseData), drafted, note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted the ${drafted.title.toLowerCase()}` : "Checked enforcing the settlement" } };
    }
  });
})();
