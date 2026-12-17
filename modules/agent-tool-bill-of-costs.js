// Agent tools for the bill of costs (#534), the same as the Bill of costs window
(function () {
  AgentTools.register({
    name: "bill_of_costs",
    rules: ["US", "GA"],
    description: "After winning: the court costs to claim from Time and costs (filing fees, service, transcripts, copies, witness fees), sorted into usually allowed, usually not and check, with missing receipts, the total and the deadline from the judgment. Can set the judgment date or days, leave a line out (exclude: entry id) or draft the bill of costs (draft: true).",
    parameters: { type: "object", properties: {
      judgmentOn: { type: "string", description: "YYYY-MM-DD" }, days: { type: "number", description: "Days to file under the court's rule" },
      exclude: { type: "string" }, include: { type: "string" }, draft: { type: "boolean" } } },
    edits: true,
    guide: "bill_of_costs lists recoverable court costs after judgment and drafts the bill of costs.",
    run: async (args, ctx) => {
      const changes = args.judgmentOn || args.days || args.exclude || args.include || args.draft;
      if (changes) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      BillOfCosts.state(caseData);
      if (args.judgmentOn || args.days) setBillOfCosts({ ...(args.judgmentOn ? { judgmentOn: args.judgmentOn } : {}), ...(args.days ? { days: args.days } : {}) });
      if (args.exclude) includeBillOfCostsLine(args.exclude, false);
      if (args.include) includeBillOfCostsLine(args.include, true);
      let draft;
      if (args.draft) { const out = draftBillOfCosts(); if (out.error) return ctx.fail(out.error); draft = out.draft.title; }
      return { result: { lines: BillOfCosts.lines(caseData), totals: BillOfCosts.totals(caseData), deadline: BillOfCosts.deadline(caseData, billOfCostsLaw()), draft, check: BillOfCosts.CHECK },
        step: draft ? { text: "Drafted the bill of costs" } : undefined };
    }
  });
})();
