// Agent tool: sweep_document. What the page viewer's "Sweep this document" button does (doc-sweep-run.js): a long
// document split into page ranges, each read by its own subagent in the shared pool, findings merged with page
// cites. Findings are returned for the agent to act on; add_to_chronology adds them as Pending facts citing the page.
AgentTools.register({
  name: "sweep_document",
  description: "Sweeps a long document page by page for something: splits it into parts, has a subagent read each part, and returns every place " +
    "that answers the question, with its page and the exact words. Use it for a long production, deposition or record where reading " +
    "a few pages isn't enough (\"go through the whole production for…\", \"find every mention of… in Exhibit 4\").",
  parameters: {
    type: "object",
    properties: {
      document: { type: "string", description: "The document's label as list_documents gives it, e.g. \"Exhibit 4\"" },
      question: { type: "string", description: "What to look for, in plain words" },
      add_to_chronology: { type: "boolean", description: "Add every finding to the chronology as a Pending fact citing its page. Only when the user asked for that." }
    },
    required: ["document", "question"]
  },
  edits: true,
  guide: "sweep_document reads every page of a long document through subagents and returns what answers the question with page cites; use it instead of read_pages when a document is long.",
  run: async (args, ctx) => {
    const out = await runDocSweep({ document: args.document, question: args.question, outside: ctx.inPool });
    if (out.note) return ctx.fail(out.note);
    let added = 0;
    if (args.add_to_chronology && out.items.length) {
      const claim = ctx.claimEdit();
      if (claim) return ctx.fail(claim);
      added = out.items.filter(it => addSweepFinding(it, { ref: out.ref }) > -1).length;
    }
    return {
      result: {
        document: out.ref, parts: out.ranges, partsFailed: out.failed, quotesNotOnThePageDropped: out.dropped,
        found: out.items.slice(0, 60).map(it => ({ page: `${out.ref}, Pg ${it.page}`, quote: it.quote, what: it.what })),
        ...(added ? { addedToChronology: added } : {}),
        ...(out.items.length > 60 ? { note: `${out.items.length - 60} more not shown.` } : {})
      },
      step: { text: `Swept ${out.ref} in ${out.ranges} part${out.ranges === 1 ? "" : "s"}: ${out.items.length} found${added ? `, ${added} added to the chronology` : ""}` }
    };
  }
});
