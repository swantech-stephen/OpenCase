// Agent tool: one search across every matter the user keeps (#1371). The same search as File → Search all matters.
(function () {
  AgentTools.register({
    name: "search_all_matters",
    description: "Search the user's OTHER matters (their other cases and records: household, farm, business, a lawsuit) for a word, name or number, " +
      "when what they ask about isn't in the open one: where is the tractor's title, which matter has the lease, did I keep that receipt. " +
      "Returns the matters that have it, with the place and a short piece of the text. Use search_case for the open matter.",
    parameters: { type: "object", properties: { query: { type: "string", description: "The word, name, number or short phrase to look for" } }, required: ["query"] },
    edits: false,
    guide: "search_all_matters looks through the user's other matters; say which matter each match is in, and that they can open it from File → Search all matters.",
    run: async (args, ctx) => {
      const q = String(args.query || "").trim();
      if (q.length < CaseSearch.MIN_QUERY) return ctx.fail(`Give at least ${CaseSearch.MIN_QUERY} characters to search for.`);
      if (IS_DEMO || !caseStorageKey) return ctx.fail("There are no other matters to search: this needs a signed-in account with more than one matter.");
      const found = await searchOtherMatters(q);
      const text = s => `${s.before}${s.match}${s.after}`;
      return {
        result: {
          mattersSearched: found.searched, serverReached: !found.unreached,
          matters: found.matters.map(m => ({ matter: m.name, ...(m.sharedBy ? { sharedBy: m.sharedBy } : {}), places: m.total, exactPhrase: !m.loose, matches: m.results.map(r => ({ where: `${r.group}: ${r.label}`, text: text(r.snippet) })) }))
        },
        step: `Searched ${found.searched} other matter${found.searched === 1 ? "" : "s"} for "${q}": ${found.matters.length ? `found in ${found.matters.length}` : "nothing"}`
      };
    }
  });
})();
