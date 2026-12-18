// Agent tool for solar panel or home energy contract problems, the same as Solar or home energy contract in the menu (#992)
(function () {
  AgentTools.register({
    name: "solar_contract",
    description: "Problems with a solar panel (or home energy) sale, loan, lease or PPA: sold door to door, promised savings that didn't appear, not installed or not turned on, underproducing, roof damage, misstated tax credit, a lien on the home. " +
      "Records the contract, the problems, monthly bills and production, and drafts a cancellation, a demand to fix or cancel, and a dispute with the lender.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ company, lender, deal: loan|lease|ppa|cash, salesHow: door|phone|store, signedOn, cancelDays, cancelledOn, price, monthly, promisedSavings (dollars), installedOn, ptoOn, demandSentOn, responseDays, answerOn, problems: { notInstalled|notConnected|underproducing|roof|savings|taxCredit|signature|lien: true|false } }" },
      add_bill: { type: "object", description: "{ month: YYYY-MM, utility, payment (dollars), produced, promised (kWh) }" },
      draft: { type: "string", enum: ["cancel", "demand", "lender"] } } },
    edits: true,
    guide: "solar_contract tracks a solar sale gone wrong and drafts the cancellation, demand and lender dispute.",
    run: async (args, ctx) => {
      const S = SolarContract, steps = [];
      if (args.set || args.add_bill || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = S.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the contract"); }
      if (args.add_bill) { const r = S.addBill(caseData, args.add_bill); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.month}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftSolarContractDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: S.read(caseData), analysis: S.analysis(caseData), warnings: S.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
