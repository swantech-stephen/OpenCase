// Agent tools for My filings library (#620): the same search, start and save as the window's buttons.
(function () {
  AgentTools.register({
    name: "search_my_filings",
    description: "Searches the person's own library of old documents they filed or saved in earlier or previous cases (motions, responses, letters) to reuse as a starting point. Gives each match's title, where it came from (case, number, filed date, outcome) and tags. Read-only.",
    parameters: { type: "object", properties: {
      query: { type: "string", description: "What to look for, e.g. \"motion to compel\"." },
      type: { type: "string", description: "A draft type or motion kind, e.g. \"compel\"." } } },
    edits: false,
    guide: "search_my_filings finds the person's own earlier filings to start from; start_draft_from_my_filing copies one into this case.",
    run: async (args, ctx) => {
      const items = await loadFilingsLibrary();
      if (!items.length) return { result: { matches: [], note: "The library is empty. The person adds documents with Save to my library on a draft." }, step: { text: "Your filings library is empty" } };
      const found = FilingsLibrary.search(items, String(args.query || ""), { type: String(args.type || ""), limit: 10 });
      return {
        result: { matches: found.map(r => ({ id: r.entry.id, title: r.entry.title, from: FilingsLibrary.origin(r.entry), tags: r.entry.tags, note: r.entry.note, preview: FilingsLibrary.textOf(r.entry.html).slice(0, 300) })) },
        step: { text: `Found ${found.length} of your earlier filing${found.length === 1 ? "" : "s"}` }
      };
    }
  });
  AgentTools.register({
    name: "start_draft_from_my_filing",
    description: "Copies a document from the person's own filings library into this case as a new draft, swapping in this case's party names, case number, county and judge and marking dates and amounts to check. Use the id from search_my_filings.",
    parameters: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    edits: true,
    guide: "start_draft_from_my_filing starts a draft from a library document; say which case it came from.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const r = await startDraftFromLibrary(String(args.id || ""));
      if (r.error) return ctx.fail(r.error);
      return {
        result: { draft: r.draft.title, from: r.origin, swapped: r.changes.filter(c => c.to).map(c => `${c.from} → ${c.to}`), notFilledIn: r.missing, marksToCheck: r.checks },
        step: { text: `Started "${r.draft.title}" from your library (${r.origin || "an earlier case"})` }
      };
    }
  });
})();
