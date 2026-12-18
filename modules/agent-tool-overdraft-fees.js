// Agent tool for overdraft and bank fees, the same as Overdraft and bank fees in the menu (#1019)
(function () {
  AgentTools.register({
    name: "overdraft_fees",
    description: "Overdraft, NSF and returned-item bank fees: fees on debit card or ATM transactions without an overdraft opt-in, repeat fees on a re-presented payment, many fees in one day, and the 60-day window to report errors. " +
      "Records each fee and drafts a refund request, a Regulation E error notice or a CFPB complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ bank, account (last 4 only), optIn: yes|no|'' }" },
      add_fee: { type: "object", description: "{ date, amount (fee, dollars), type: overdraft|nsf|extended|transfer|other, merchant (payee), txnAmount (payment, dollars), channel: debit|atm|check|ach|other, statementOn, disputedOn, refunded (dollars) }" },
      update_fee: { type: "object", description: "{ id: F1, ...any add_fee field }" },
      draft: { type: "string", enum: ["refund", "error", "cfpb"] },
      fees: { type: "array", items: { type: "string" }, description: "For draft: fee ids; omit for every fee not refunded" } } },
    edits: true,
    guide: "overdraft_fees records bank overdraft and NSF fees, flags fees without an opt-in or repeated, and drafts a refund request, error notice or CFPB complaint.",
    run: async (args, ctx) => {
      const O = OverdraftFees, steps = [];
      if (args.set || args.add_fee || args.update_fee || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = O.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the account"); }
      if (args.add_fee) { const r = O.addFee(caseData, args.add_fee); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_fee) { const { id, ...f } = args.update_fee; const r = O.updateFee(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftOverdraftFeesDoc(args.draft, args.fees || []); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: O.read(caseData), analysis: O.analysis(caseData), warnings: O.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
