// Agent tool for a payday, installment or car title loan, the same as Payday or title loan in the menu (#930)
(function () {
  AgentTools.register({
    name: "payday_loan",
    description: "A payday loan, high-interest installment loan or car title loan: the lender keeps pulling money from my bank account, rolling it over, or threatening to take my car. " +
      "Works out the APR, flags the Military Lending Act 36% cap and unlicensed lenders, finds the last day to stop the next bank withdrawal (stop payment 3 business days before), " +
      "logs payments, fees and bounced pulls, and drafts a revocation of the ACH authorization, a stop-payment request to the bank, a payment plan request and a complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ lender, kind: payday|installment|title, state, online (true/false), licensed: yes|no|unknown, military (true/false), amount (dollars), fee (dollars each term), termDays, rollovers, takenOn, bank, account (last 4), nextPullOn, revokedOn, stopPaymentOn, complaintOn, notes }" },
      add_log: { type: "array", items: { type: "object" }, description: "[{ date: YYYY-MM-DD, type: payment|fee|failed, amount (dollars), note }]" },
      remove: { type: "string", description: "id of a log entry" },
      draft: { type: "string", enum: ["revoke", "stop", "plan", "complaint"] } } },
    edits: true,
    guide: "payday_loan handles payday and title loans: APR, Military Lending Act, stopping bank pulls, a payment log and drafts.",
    run: async (args, ctx) => {
      const P = PaydayLoan, steps = [];
      if (args.set || args.add_log || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = P.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the loan"); }
      for (const x of Array.isArray(args.add_log) ? args.add_log : []) { const r = P.addEntry(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_log?.length) steps.push(`Logged ${args.add_log.length} entr${args.add_log.length === 1 ? "y" : "ies"}`);
      if (args.remove) { const r = P.removeEntry(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed a log entry"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftPaydayLoanDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: P.read(caseData), apr: P.apr(caseData), totals: P.totals(caseData), stopBy: P.stopBy(caseData), warnings: P.warnings(caseData), drafted, note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
