// Agent tool for the records overview, the same as Records → Records overview (#1114)
(function () {
  AgentTools.register({
    name: "records_overview",
    description: "An overview of everything the user keeps in Records: each area (journal, people, renewals, equipment, vehicles, home inventory, insurance, contracts, " +
      "pay records, business records, farm records), how many entries it has and what needs a look (due dates, missing papers, open claims). Use it to see what's on file before digging into one area.",
    parameters: { type: "object", properties: {
      area: { type: "string", description: "Only this area's id (e.g. insurance, vehicles, payroll)" } } },
    edits: false,
    guide: "records_overview lists every records area with its count and what needs a look, flagged areas first.",
    run: async (args, ctx) => {
      const farm = typeof recordsFarmShown === "function" ? recordsFarmShown() : true;
      let list = RecordsOverview.overview(caseData, { farm });
      if (args.area) { list = list.filter(a => a.id === args.area); if (!list.length) return ctx.fail(`No records area "${args.area}". Areas: ${RecordsOverview.AREAS.map(a => a.id).join(", ")}`); }
      const flagged = list.filter(a => a.flags.length).length;
      return { result: { areas: list, summary: RecordsOverview.summaryText(caseData, { farm }) }, step: `Records overview: ${list.length} area${list.length === 1 ? "" : "s"}, ${flagged} flagged` };
    }
  });
})();
