// Agent tool for disputing credit report errors (#785), the same as Credit report errors in the menu
(function () {
  AgentTools.register({
    name: "credit_dispute",
    description: "Wrong information on my credit report (an account that isn't mine, wrong balance, reported late): track disputes with Equifax, Experian and TransUnion and the company that reported it, the 30 day investigation deadline and results, and draft the dispute letters under the Fair Credit Reporting Act.",
    parameters: { type: "object", properties: {
      items: { type: "array", items: { type: "object", properties: { furnisher: { type: "string" }, account: { type: "string" }, bureaus: { type: "array", items: { type: "string", enum: Object.keys(CreditDispute.BUREAUS) } }, problem: { type: "string", enum: Object.keys(CreditDispute.PROBLEMS) }, proof: { type: "string" }, discoveredOn: { type: "string" } } } },
      dispute: { type: "object", description: "{ to: equifax|experian|transunion|furnisher:<company>, itemIds?, sentOn, receivedOn? } records a dispute sent" },
      update: { type: "object", description: "{ id, receivedOn?, moreInfoOn?, result?: pending|fixed|deleted|verified|noResponse }" },
      draft: { type: "string", description: "Draft the letter to equifax, experian, transunion or furnisher:<company>" } } },
    edits: true,
    rules: ["US"],
    guide: "credit_dispute tracks credit report errors, bureau and furnisher disputes and their 30-day deadlines, and drafts the letters.",
    run: async (args, ctx) => {
      const items = Array.isArray(args.items) ? args.items : [];
      if (items.length || args.dispute || args.update || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const errors = [];
      items.forEach(i => { const r = CreditDispute.addItem(caseData, i); if (r.error) errors.push(`${i.furnisher || "?"}: ${r.error}`); });
      if (args.dispute) {
        const s = CreditDispute.read(caseData), to = String(args.dispute.to || "");
        const ids = args.dispute.itemIds || s.items.filter(i => to in CreditDispute.BUREAUS ? !i.bureaus.length || i.bureaus.includes(to) : `furnisher:${i.furnisher}` === to).map(i => i.id);
        const r = CreditDispute.addDispute(caseData, { ...args.dispute, itemIds: ids });
        if (r.error) return ctx.fail(r.error);
      }
      if (args.update) { const r = CreditDispute.updateDispute(caseData, args.update.id, args.update); if (r.error) return ctx.fail(r.error); }
      if (items.length || args.dispute || args.update) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftCreditDispute(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; }
      return { result: { items: CreditDispute.read(caseData).items, disputes: CreditDispute.disputes(caseData), warnings: CreditDispute.warnings(caseData), errors, drafted },
        step: drafted ? { text: `Drafted "${drafted}"` } : items.length || args.dispute || args.update ? { text: "Updated the credit disputes" } : undefined };
    }
  });
})();
