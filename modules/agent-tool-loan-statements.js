// Agent tool for loan and mortgage statements (#1213), the same as Loan statements in the menu
(function () {
  AgentTools.register({
    name: "loan_statements",
    description: "Read monthly mortgage or loan statements (payment received and how it was split into principal, interest, escrow and fees, principal and escrow balances, late fees, past due), line them up by month, point out what doesn't follow (a payment not applied, principal that went up, a late fee after an on-time payment, an escrow change, fees), add the payments to Loans and draft a notice of error.",
    parameters: { type: "object", properties: {
      read: { type: "array", items: { type: "string" }, description: "Exhibit ids of statements to read" },
      loan_id: { type: "string", description: "Which loan in Loans (LN1…); empty for one not in Loans" },
      to_loans: { type: "boolean", description: "Add the statements' payments and latest balance to the loan in Loans" },
      notice: { type: "array", items: { type: "string" }, description: "Point ids (from the line-up) to put in a notice of error; drafts it in Mortgage servicer errors" } } },
    edits: true,
    guide: "loan_statements reads mortgage/loan statements month by month, flags what doesn't follow, and drafts a notice of error.",
    run: async (args, ctx) => {
      const S = LoanStatements, steps = [];
      const loanId = args.loan_id != null ? args.loan_id : ((window.Loans ? Loans.list(caseData) : []).filter(l => !l.paidOff).length === 1 ? Loans.list(caseData).find(l => !l.paidOff).id : "");
      if ((args.read && args.read.length) || args.to_loans || (args.notice && args.notice.length)) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      for (const id of args.read || []) {
        const ex = (CaseDocs.exhibits(caseData) || []).find(x => x.id === id);
        if (!ex) return ctx.fail(`No exhibit ${id}.`);
        const r = await readLoanStatement(ex, { loanId, outside: ctx.inPool });
        if (r.error) return ctx.fail(r.error);
        steps.push(`Read ${id}`);
      }
      if (args.to_loans) { const r = S.toLoan(caseData, loanId); if (r.error) return ctx.fail(r.error); saveCaseState(); steps.push(`Added ${r.added} payment(s) to Loans`); }
      let drafted = null;
      if (args.notice && args.notice.length) { const r = draftStatementNotice(loanId, args.notice); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const { rows, points } = S.lineUp(S.list(caseData, loanId));
      return { result: { loanId, months: rows.map(s => ({ id: s.id, cite: s.cite, ...Object.fromEntries(Object.entries(s.fields).map(([k, v]) => [k, S.show(k, v)])) })), points: points.map(p => ({ id: p.id, month: p.month, kind: p.kind, what: p.what })), drafted, note: "Points are things to check, not findings." },
        step: { text: steps.join("; ") || "Lined up the statements" } };
    }
  });
})();
