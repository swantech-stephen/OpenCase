// Agent tool for getting bail money back, the same as Get bail money back in the menu (#981)
(function () {
  AgentTools.register({
    name: "bail_refund",
    description: "Get cash bail refunded, or bail bond collateral (a car title, house deed, jewelry, cash) returned by a bondsman, after a criminal case ends or charges are dropped. " +
      "Tracks who paid, the outcome, exoneration, deductions and collateral, and drafts a refund request to the court clerk, a collateral demand and a state insurance department complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ kind: cash|surety|property, defendant, caseNumber, court, state, amount (dollars), paidBy, paidOn, receipt, outcome: pending|dismissed|acquitted|plea|missed, outcomeOn, exoneratedOn, deductions (dollars), refundAskedOn, refundGotOn, refundAmount (dollars), bondCompany, agent, premium (dollars), collateralAskedOn, responseDays, complaintOn }" },
      add_collateral: { type: "object", description: "{ what, value (dollars), returnedOn }" },
      draft: { type: "string", enum: ["refund", "collateral", "complaint"] } } },
    edits: true,
    guide: "bail_refund tracks getting cash bail or bond collateral back and drafts the requests.",
    run: async (args, ctx) => {
      const B = BailRefund, steps = [];
      if (args.set || args.add_collateral || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = B.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the bail"); }
      if (args.add_collateral) { const r = B.addCollateral(caseData, args.add_collateral); if (r.error) return ctx.fail(r.error); steps.push(`Added collateral ${r.item.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftBailRefundDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: B.read(caseData), analysis: B.analysis(caseData), warnings: B.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
