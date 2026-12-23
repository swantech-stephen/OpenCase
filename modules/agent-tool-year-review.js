// Agent tool for Records → This year (#1396): one year of the matter added up, month by month. Read-only.
(function () {
  AgentTools.register({
    name: "year_review",
    description: "A year of the matter on one page: money paid out and in for each month and for the year, the largest payments, sales, service and repairs with their cost, " +
      "the dates that came around, and what needs a look. Use it for 'how did the year go', a year-end review, an annual summary or 'what did we spend this year'.",
    parameters: { type: "object", properties: {
      year: { type: "string", description: "The year as YYYY; leave out for the current year" } } },
    edits: false,
    guide: "year_review adds up one year month by month (money, sales, service, dates) from what is kept; it gives numbers, not advice.",
    run: async (args, ctx) => {
      const year = args.year == null ? "" : String(args.year);
      if (year && !YearReview.isYear(year)) return ctx.fail("year is four digits, like 2026.");
      const r = YearReview.build(caseData, { year, farm: MatterType.of(caseData) === "farm" });
      return { result: { year: r.year, empty: r.empty, text: YearReview.text(r), otherYears: YearReview.years(caseData).filter(y => y !== r.year) }, step: `Looked back at ${r.year}` };
    }
  });
})();
