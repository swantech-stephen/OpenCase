// Agent tool for student loans (#836), the same as Student loans in the menu
(function () {
  AgentTools.register({
    name: "student_loans",
    description: "Student loans: federal or private student loan in default or behind, wage garnishment notice, tax refund taken (Treasury offset), sued over a private student loan, rehabilitation, consolidation, income-driven repayment, discharge or forgiveness. Lists each loan with its servicer, status and balance; counts the 30 days to ask for a garnishment hearing; works out the time limit on private loans; drafts a garnishment hearing request, a records request, a private loan dispute and a summary.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ state: GA|FL|AL|SC|TN|CA|NC|VA|TX|US, awgNoticeOn, hearingAskedOn, offsetNoticeOn, recordsAskedOn, suedOn, answerDays }" },
      add_loans: { type: "array", items: { type: "object" }, description: "[{ servicer, kind: federal|private, status: current|delinquent|default|collection, balance (dollars), lastPaidOn }]" },
      options: { type: "array", items: { type: "string", enum: ["idr", "rehab", "consolidate", "pause", "closed", "defense", "tpd", "pslf", "settle"] }, description: "Options to mark for asking about" },
      draft: { type: "string", enum: ["summary", "hearing", "records", "dispute"], description: "Draft the summary, garnishment hearing request, records request or private loan dispute" } } },
    edits: true,
    guide: "student_loans handles student loan default, garnishment, offsets, options and private loan collection.",
    run: async (args, ctx) => {
      const S = StudentLoans, steps = [];
      if (args.set || args.add_loans || args.options || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = S.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the notices"); }
      for (const l of args.add_loans || []) {
        const r = S.addLoan(caseData, typeof l.balance === "number" ? { ...l, balance: String(l.balance) } : l);
        if (r.error) return ctx.fail(r.error);
        steps.push(`Added ${r.loan.servicer}`);
      }
      for (const o of args.options || []) { const r = S.toggleOption(caseData, o, true); if (r.error) return ctx.fail(r.error); }
      if (args.options?.length) steps.push(`Marked ${args.options.length} option${args.options.length === 1 ? "" : "s"}`);
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftStudentLoanDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { loans: S.read(caseData), totals: S.totals(caseData), privateLimits: S.privateLimits(caseData), dates: S.dates(caseData), warnings: S.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
