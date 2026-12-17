// Agent tool for a car repossession and deficiency (#804), the same as Car repossession in the menu
(function () {
  AgentTools.register({
    name: "repossession",
    description: "Car repossession and the deficiency balance after the sale: the loan, the repossession (breach of the peace, personal property left in the car), the notice of sale, the sale price against the car's value, the deficiency the lender claims checked against UCC Article 9, and letters asking for the explanation and disputing the deficiency.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ lender, lenderAddress, account, vehicle, vin, contractOn, amountFinanced, financeCharge, defaultOn, repoOn, balanceAtRepo, breachOfPeace, breachNote, propertyLeft, propertyRequestedOn, propertyReturnedOn, noticeOn, saleKind: private|public|unknown, saleOn, salePrice, valuation, repoExpenses, deficiencyClaimed, deficiencyLetterOn, explanationRequestedOn, explanationReceivedOn }" },
      letter: { type: "string", enum: ["accounting", "dispute"], description: "Draft the request for the deficiency explanation, or the deficiency dispute" } } },
    edits: true,
    guide: "repossession checks a car repossession and deficiency against UCC Article 9 and drafts letters.",
    run: async (args, ctx) => {
      const R = Repossession;
      if (args.set || args.letter) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const steps = [];
      if (args.set) { const r = R.set(caseData, args.set); if (r.error) return ctx.fail(r.error); saveCaseState(); steps.push("Updated the repossession"); }
      let drafted = null;
      if (args.letter) { const r = draftRepoLetter(args.letter); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { repossession: R.read(caseData), figures: R.figures(caseData), warnings: R.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
