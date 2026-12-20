// Agent tool for disputing credit report errors (#785), the same as Credit report errors in the menu
(function () {
  AgentTools.register({
    name: "credit_dispute",
    description: "Wrong information on my credit report (an account that isn't mine, wrong balance, reported late): read a credit report exhibit into its accounts and inquiries, compare Equifax, Experian and TransUnion reports to find disagreements, track disputes with Equifax, Experian and TransUnion and the company that reported it, the 30 day investigation deadline and results, and draft the dispute letters under the Fair Credit Reporting Act.",
    parameters: { type: "object", properties: {
      items: { type: "array", items: { type: "object", properties: { furnisher: { type: "string" }, account: { type: "string" }, bureaus: { type: "array", items: { type: "string", enum: Object.keys(CreditDispute.BUREAUS) } }, problem: { type: "string", enum: Object.keys(CreditDispute.PROBLEMS) }, proof: { type: "string" }, discoveredOn: { type: "string" } } } },
      dispute: { type: "object", description: "{ to: equifax|experian|transunion|furnisher:<company>, itemIds?, sentOn, receivedOn? } records a dispute sent" },
      update: { type: "object", description: "{ id, receivedOn?, moreInfoOn?, result?: pending|fixed|deleted|verified|noResponse }" },
      draft: { type: "string", description: "Draft the letter to equifax, experian, transunion or furnisher:<company>" },
      read: { type: "string", description: "Read a credit report exhibit (its id, like EX-3) into accounts and inquiries, or \"all\" for every exhibit that looks like one" },
      compare: { type: "boolean", description: "List the accounts read and where reports from different bureaus disagree" },
      dispute_account: { type: "object", description: "{ report: CR1, account: A2, problem? } adds a read account as an item to dispute, with the report's words as proof" } } },
    edits: true,
    rules: ["US"],
    guide: "credit_dispute reads credit report exhibits and compares bureaus (read, compare, dispute_account), tracks credit report errors, bureau and furnisher disputes and their 30-day deadlines, and drafts the letters.",
    run: async (args, ctx) => {
      const items = Array.isArray(args.items) ? args.items : [];
      const reads = [];
      if (args.read || args.dispute_account) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.read) {
        const all = CaseDocs.exhibits(caseData) || [];
        const want = String(args.read).trim().toLowerCase() === "all" ? creditReportCandidates().filter(x => !x.report).map(x => x.ex) : all.filter(x => String(x.id).toLowerCase() === String(args.read).trim().toLowerCase());
        if (!want.length) return ctx.fail(String(args.read).toLowerCase() === "all" ? "No unread exhibits look like credit reports." : `No exhibit ${args.read}.`);
        for (const ex of want) { const r = await readCreditReport(ex, { outside: ctx.inPool }); reads.push(r.error ? { exhibit: ex.id, error: r.error } : { exhibit: ex.id, report: r.report.id, bureau: r.report.bureau, accounts: r.report.accounts.length }); }
      }
      if (args.dispute_account) { const d = args.dispute_account, r = addCreditReportDispute(d.report, d.account, d.problem); if (r.error) return ctx.fail(r.error); }
      if (args.read || args.compare || args.dispute_account) {
        const reports = CreditReport.list(caseData).map(r => ({ id: r.id, bureau: r.bureau, reportDate: r.reportDate, cite: r.cite, accounts: r.accounts.map(a => ({ id: a.id, creditor: a.creditor, last4: a.last4, balance: CreditReport.money(a.balance), status: a.status, lates: a.lates, collection: a.collection, cite: a.cite })), inquiries: r.inquiries.length }));
        const disagree = CreditReport.compare(caseData).filter(g => g.diffs.length || g.missing.length).map(g => ({ creditor: g.creditor, last4: g.last4, on: g.rows.map(x => `${x.reportId}:${x.account.id}`), diffs: g.diffs.map(d => d.text), notOn: g.missing }));
        if (!(items.length || args.dispute || args.update || args.draft)) return { result: { reads, reports, disagree, items: CreditDispute.read(caseData).items }, step: args.read ? { text: `Read ${reads.filter(r => !r.error).length} credit report(s)` } : args.dispute_account ? { text: "Added an item to dispute from a credit report" } : undefined };
      }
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
