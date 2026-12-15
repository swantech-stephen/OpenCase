// Agent tool: read the case's own lists (facts, exhibits, discovery, counts) past what fits in the agent's starting
// summary. On a very large case the summary says how many it left out; this reads them a page at a time or by words.
AgentTools.register({
  name: "read_case_items",
  description: "Reads items from one of the case's lists: timeline (chronology facts), exhibits, interrogatories, documentRequests or counts. Give from (1-based position) to page through, or query (words that must all appear) to find items. Use it when the case summary says items were not shown.",
  parameters: {
    type: "object",
    properties: {
      section: { type: "string", enum: CaseContext.IDS },
      from: { type: "integer", description: "1-based position to start at (default 1); with a query, the position among its matches" },
      limit: { type: "integer", description: "Most items to return (default 40, at most 200)" },
      query: { type: "string", description: "Words that must all appear in the item" }
    },
    required: ["section"]
  },
  edits: false,
  guide: "read_case_items: page through or search the case's facts, exhibits, discovery and counts when the summary left some out.",
  run: async (args, ctx) => {
    const out = CaseContext.read(ctx.caseData || caseData, args.section, {
      from: args.from, limit: args.limit, query: args.query,
      exhibits: CaseDocs.exhibits(ctx.caseData || caseData) || [], tagsOf: ex => CaseDocs.customTags(ex)
    });
    if (out.error) return ctx.fail(out.error);
    const what = args.query ? `"${args.query}" in ${args.section}` : `${args.section} from ${args.from || 1}`;
    return { result: out, step: { text: `Read ${out.shown} of ${out.total} ${args.section === "timeline" ? "facts" : args.section} (${what})` } };
  }
});
