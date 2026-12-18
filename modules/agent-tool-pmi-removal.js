// Agent tool for removing PMI, the same as Remove PMI in the menu (#1009)
(function () {
  AgentTools.register({
    name: "pmi_removal",
    description: "Remove or cancel private mortgage insurance (PMI) on a mortgage under the Homeowners Protection Act: dates the loan reaches 80 and 78 percent of the original value, the midpoint, current loan-to-value, PMI paid after it should have ended. " +
      "Drafts a cancellation request, a follow-up or a CFPB complaint. Notes FHA mortgage insurance (MIP) rules differ.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ servicer, loan, state, loanType: conventional|fha|other, closedOn, originalValue, originalBalance, rate (percent), termMonths, currentBalance, balanceOn, pmiMonthly, late30, late60, appraisedValue, appraisedOn, requestedOn, endedOn } (money in dollars)" },
      draft: { type: "string", enum: ["request", "followup", "cfpb"] } } },
    edits: true,
    guide: "pmi_removal works out when PMI can be cancelled or must end and drafts the request, a follow-up or a CFPB complaint.",
    run: async (args, ctx) => {
      const P = PmiRemoval, steps = [];
      if (args.set || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = P.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the loan"); saveCaseState(); }
      let drafted = null;
      if (args.draft) { const r = draftPmiRemovalDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: P.read(caseData), analysis: P.analysis(caseData), warnings: P.warnings(caseData), drafted, note: "Money is in cents. Dates are by the original amortization schedule. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
