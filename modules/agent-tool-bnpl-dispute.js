// Agent tool for buy now, pay later disputes, the same as Buy now, pay later in the menu (#1012)
(function () {
  AgentTools.register({
    name: "bnpl_dispute",
    description: "Buy now, pay later (pay in 4) disputes with Affirm, Klarna, Afterpay, Zip, PayPal Pay in 4 and similar: order never arrived, returned, defective, charged twice, canceled or not the user's, with installments and late fees still charged. " +
      "Records each plan, flags installments due after the problem and late fees during a dispute, and drafts a lender dispute, a merchant refund request, a CFPB complaint or a card or bank dispute.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ payWith: debit|credit|bank|other }" },
      add_plan: { type: "object", description: "{ lender, merchant, order, amount (dollars), count (installments, default 4), every (days, default 14), firstOn, problem: notArrived|returned|defective|double|unauthorized|canceled|other, problemOn, merchantOn, lenderOn, paid, lateFees (dollars) }" },
      update_plan: { type: "object", description: "{ id: L1, status: open|resolved, ...any add_plan field }" },
      draft: { type: "string", enum: ["lender", "merchant", "cfpb", "card"] },
      plan: { type: "string", description: "For draft: one plan id like L1; omit for every open plan with a problem" } } },
    edits: true,
    guide: "bnpl_dispute records pay-later plans with a problem and drafts the lender dispute, merchant refund request, CFPB complaint or card dispute.",
    run: async (args, ctx) => {
      const B = BnplDispute, steps = [];
      if (args.set || args.add_plan || args.update_plan || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = B.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated payment method"); }
      if (args.add_plan) { const r = B.addPlan(caseData, args.add_plan); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_plan) { const { id, ...f } = args.update_plan; const r = B.updatePlan(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftBnplDisputeDoc(args.draft, args.plan || ""); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: B.read(caseData), analysis: B.analysis(caseData), warnings: B.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
