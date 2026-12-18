// Agent tool for debt relief company fees, the same as Debt relief company fees in the menu (#1022)
(function () {
  AgentTools.register({
    name: "debt_relief",
    description: "Debt settlement and credit repair companies: fees taken before a debt was settled or before the work was done, fees above the contract, creditors suing while debts are enrolled, and dedicated account money not returned after canceling. " +
      "Records the contract, debts and fees, and drafts a cancellation and refund demand, an account release request or an FTC and attorney general complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ company, kind: settlement|repair, signedOn, feePct (contract percent of enrolled debt), doneOn (repair work completed), canceledOn, accountHolder, balance (dollars), releaseAskedOn }" },
      add_debt: { type: "object", description: "{ creditor, enrolled (dollars), status: enrolled|settled|sued|dropped, settledOn, settledFor (dollars), suedOn }" },
      update_debt: { type: "object", description: "{ id: D1, ...any add_debt field }" },
      add_fee: { type: "object", description: "{ date, amount (dollars), debt (D1, if the fee was for one debt) }" },
      remove: { type: "string", description: "A debt or fee id like D1 or F1" },
      draft: { type: "string", enum: ["cancel", "release", "complaint"] } } },
    edits: true,
    guide: "debt_relief checks debt settlement or credit repair fees and drafts a cancellation and refund demand, an account release request or a complaint.",
    run: async (args, ctx) => {
      const D = DebtRelief, steps = [];
      if (args.set || args.add_debt || args.update_debt || args.add_fee || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = D.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the contract"); }
      if (args.add_debt) { const r = D.addDebt(caseData, args.add_debt); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_debt) { const { id, ...f } = args.update_debt; const r = D.updateDebt(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (args.add_fee) { const r = D.addFee(caseData, args.add_fee); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.remove) { const r = D.remove(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftDebtReliefDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: D.read(caseData), analysis: D.analysis(caseData), warnings: D.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
