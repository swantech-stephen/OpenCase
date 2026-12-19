// Agent tool for the emergency binder, the same as Records → Emergency binder (#1116)
(function () {
  AgentTools.register({
    name: "emergency_binder",
    description: "An emergency binder or 'if something happens to me' packet for whoever steps in: where the important papers are, insurance and agents, people to call, " +
      "vehicles and property, the business and its owners, farm leases and dates coming due, pulled from the user's records. Numbers show only the last four unless full is set.",
    parameters: { type: "object", properties: {
      sections: { type: "array", items: { type: "string", enum: ["papers", "insurance", "people", "property", "business", "farm", "dates"] }, description: "Sections to include (default all)" },
      owner: { type: "string", description: "Whose binder, for the title" },
      full: { type: "boolean", description: "Show full account, policy and serial numbers" },
      draft: { type: "boolean", description: "Put the binder in a draft to print" } } },
    edits: true,
    guide: "emergency_binder gathers papers, insurance, people, property, business and coming dates into one printout for whoever steps in, and lists what's missing.",
    run: async (args, ctx) => {
      if (args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const farm = typeof recordsFarmShown === "function" ? recordsFarmShown() : true;
      const sections = Array.isArray(args.sections) && args.sections.length ? args.sections : undefined;
      const g = EmergencyBinder.gather(caseData, { sections, full: !!args.full, farm });
      let drafted = null;
      if (args.draft) drafted = draftEmergencyBinder({ sections, full: !!args.full, owner: args.owner || "" }).title;
      return { result: { counts: g.counts, missing: g.missing, sections: g.sections, drafted },
        step: drafted ? `Drafted "${drafted}"` : `Emergency binder: ${EmergencyBinder.summaryText(caseData, { sections, farm })}` };
    }
  });
})();
