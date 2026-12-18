// Agent tool for a co-signer or lease guarantor, the same as Co-signed a loan or lease in the menu (#982)
(function () {
  AgentTools.register({
    name: "cosigner",
    description: "Someone co-signed a loan (student, car, personal, credit card, mortgage) or guaranteed a lease and wants off it, or the borrower stopped paying and the co-signer is being billed or sued. " +
      "Records the account, status and the co-signer's payments, and drafts a co-signer release request, a payment history request and a letter asking the borrower to repay or refinance.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ kind: student|car|personal|card|mortgage|lease|other, lender, borrower, account, signedOn, balance (dollars), monthly (dollars), status: current|behind|collections|sued|paid, behindSince, onTime, noticeGiven: yes|no|unsure, historyAskedOn, historyGotOn, releaseAskedOn, releaseAnswer, borrowerAskedOn, responseDays }" },
      add_payment: { type: "object", description: "{ on, amount (dollars) }: a payment the co-signer made" },
      draft: { type: "string", enum: ["release", "history", "borrower"] } } },
    edits: true,
    guide: "cosigner tracks a co-signed loan or guaranteed lease and drafts a release request, a payment history request and a letter to the borrower.",
    run: async (args, ctx) => {
      const C = Cosigner, steps = [];
      if (args.set || args.add_payment || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = C.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the co-signed account"); }
      if (args.add_payment) { const r = C.addPayment(caseData, args.add_payment); if (r.error) return ctx.fail(r.error); steps.push(`Added payment ${r.payment.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftCosignerDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: C.read(caseData), analysis: C.analysis(caseData), warnings: C.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
