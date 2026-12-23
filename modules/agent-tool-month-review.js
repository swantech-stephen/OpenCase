// Agent tool for Records → This month (#1383): one month of the matter added up. Read-only.
(function () {
  AgentTools.register({
    name: "month_review",
    description: "A month of the matter on one page: money paid out, deposited and billed with the largest payments, sales, notes jotted down, what happened, " +
      "service and repairs, dates that fell in the month, what is due next month, and what needs a look. Use it for 'what happened this month', a monthly look-back or a month-end review.",
    parameters: { type: "object", properties: {
      month: { type: "string", description: "The month as YYYY-MM; leave out for the current month" } } },
    edits: false,
    guide: "month_review adds up one month (money, sales, notes, events, service, dates) from what is kept; it gives numbers, not advice.",
    run: async (args, ctx) => {
      const month = args.month == null ? "" : String(args.month);
      if (month && !MonthReview.isMonth(month)) return ctx.fail("month is a year and month like 2026-07.");
      const r = MonthReview.build(caseData, { month, farm: MatterType.of(caseData) === "farm" });
      return { result: { month: r.month, empty: r.empty, text: MonthReview.text(r), otherMonths: MonthReview.months(caseData).filter(m => m !== r.month).slice(0, 12) }, step: `Looked back at ${r.label}` };
    }
  });
})();
