// Agent tool for Loans and debts, the same as Records → Loans and debts (#1126)
(function () {
  AgentTools.register({
    name: "loans",
    description: "Loans and debts: list every loan (mortgage, farm operating loan, equipment or vehicle loan, line of credit) with balance, payment, " +
      "next due date, maturity, collateral and reports the lender asks for; add or update a loan, record a payment, or add a report. Money in dollars.",
    parameters: { type: "object", properties: {
      action: { type: "string", enum: ["list", "add", "update", "paid", "add_report", "report_sent"], description: "Default list" },
      id: { type: "string", description: "Loan id (LN1) for update, paid, add_report, report_sent" },
      fields: { type: "object", description: "For add/update: kind (mortgage, operating, equipment, vehicle, line, land, personal, student, business, other), lender, number, contact, balance, balanceAsOf, rate, payment, every (months: 1, 3, 6, 12, 0), nextDue, maturity, collateral, notes" },
      on: { type: "string", description: "For paid: the date paid (YYYY-MM-DD)" },
      balance: { type: "number", description: "For paid: the new balance from the statement, in dollars" },
      report: { type: "object", description: "For add_report: { what, due (YYYY-MM-DD), every (months, 0 = once) }; for report_sent: { id }" } } },
    edits: true,
    guide: "loans lists loans with balances, payments, due dates and lender reports, and records payments; it uses only the numbers the user gives and gives no borrowing advice.",
    run: async (args, ctx) => {
      const act = args.action || "list";
      if (act !== "list") { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      let r = null;
      if (act === "add") r = Loans.add(caseData, args.fields || {});
      else if (act === "update") r = Loans.update(caseData, args.id, args.fields || {});
      else if (act === "paid") r = Loans.paid(caseData, args.id, { on: args.on || undefined, balance: args.balance });
      else if (act === "add_report") r = Loans.addReport(caseData, args.id, args.report || {});
      else if (act === "report_sent") r = Loans.reportSent(caseData, args.id, (args.report || {}).id);
      if (r && r.error) return ctx.fail(r.error);
      if (r) { saveCaseState(); window.renderDeadlines?.(); }
      const loans = Loans.list(caseData).map(l => ({ id: l.id, kind: l.kind, lender: l.lender, number: Loans.mask(l.number), balance: l.balance / 100, balanceAsOf: l.balanceAsOf, rate: l.rate, payment: l.payment / 100, every: l.every, nextDue: l.nextDue, maturity: l.maturity, collateral: l.collateral, paidOff: l.paidOff, paymentsLeft: Loans.paymentsLeft(l), reports: (l.reports || []).filter(x => !x.done) }));
      return { result: { loans, warnings: Loans.warnings(caseData), changed: r ? act : null }, step: `${r ? `${act}: done. ` : ""}${Loans.summaryText(caseData)}` };
    }
  });
})();
