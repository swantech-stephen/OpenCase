// Agent tool for the tax-time packet, the same as Records → Tax-time packet (#1117)
(function () {
  AgentTools.register({
    name: "tax_packet",
    description: "Gather a year's records for a tax preparer or year-end taxes: money in and out by category, mileage, payroll, equipment bought, sold and repaired, " +
      "farm program payments, grain and livestock sales, insurance premiums and the tax forms received (W-2, 1099, 1098), with what's missing. Records only; it does not give tax advice.",
    parameters: { type: "object", properties: {
      year: { type: "string", description: "The year, like 2026 (default: the latest year with records)" },
      owner: { type: "string", description: "Name for the cover page" },
      draft: { type: "boolean", description: "Put the cover page in a draft" } } },
    edits: true,
    guide: "tax_packet totals a year's records from Money, Vehicle log, Hours and pay, Equipment, Farm programs, sales and insurance, and lists what's missing; records, not tax advice.",
    run: async (args, ctx) => {
      if (args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const year = String(args.year || taxPacketDefaultYear());
      const p = TaxPacket.build(caseData, year, { farm: taxPacketFarm() });
      if (p.error) return ctx.fail(p.error);
      let drafted = null;
      if (args.draft) drafted = draftTaxPacket(year, args.owner || "").title;
      const { files, ...rest } = p;
      return { result: { ...rest, files: files.map(f => f.name), drafted }, step: drafted ? `Drafted "${drafted}"` : `Tax-time packet ${TaxPacket.summaryText(p)}` };
    }
  });
})();
