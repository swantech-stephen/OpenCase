// Agent tools: list_documents, outline_document, read_pages, find_in_documents, search_meaning. The chat agent looks through the
// case's documents the way a person does (DocBrowser, doc-browser.js): list them by title, skim one's headings
// page by page, read the pages it picks, and search all of them for exact words. Read-only, so they are offered
// in Ask mode too. A person does the same in the Documents list and the page viewer.
(function () {
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const tools = [
    {
      name: "list_documents",
      guide: "To find something in the documents (any format), look like a person would: list_documents, outline_document the likely ones, read_pages on the pages that look right, and find_in_documents for exact words. Quote only pages you have read.",
      run: (a) => { const r = DocBrowser.runTool(caseData, "list_documents", a); return { result: r, step: { text: `Listed ${plural(r.documents.length, "document")}` } }; }
    },
    {
      name: "outline_document",
      run: (a) => { const r = DocBrowser.runTool(caseData, "outline_document", a); return { result: r, step: { text: r.error ? r.error : `Skimmed ${r.ref} (${plural(r.pages.length, "page")})` } }; }
    },
    {
      name: "read_pages",
      run: (a) => {
        const r = DocBrowser.runTool(caseData, "read_pages", a);
        const nums = (r.text || "").match(/=== .*?, Pg (\d+) ===/g) || [];
        return { result: r, step: { text: r.error ? r.error : `Read ${r.ref}, Pg ${nums.map(m => m.match(/Pg (\d+)/)[1]).join(", ")}` } };
      }
    },
    {
      name: "find_in_documents",
      run: (a) => { const r = DocBrowser.runTool(caseData, "find_in_documents", a); return { result: r, step: { text: r.error ? r.error : `Searched the documents for “${a.query}”: ${plural(r.total, "line")}` } }; }
    }
  ];
  tools.forEach(t => {
    const schema = DocBrowser.TOOLS.find(x => x.function.name === t.name).function;
    AgentTools.register({
      name: t.name,
      description: schema.description,
      parameters: schema.parameters,
      edits: false,
      subagents: true,
      ...(t.guide ? { guide: t.guide } : {}),
      run: async (args) => t.run(args || {})
    });
  });

  // search_meaning: pages close in meaning to a question (issue #450). Needs an embedding model in AI settings;
  // without one it says so, and find_in_documents still works.
  const meaning = DocBrowser.MEANING_TOOL.function;
  AgentTools.register({
    name: "search_meaning",
    description: `${meaning.description} Needs search by meaning on in AI settings.`,
    parameters: meaning.parameters,
    edits: false,
    subagents: true,
    guide: DocBrowser.MEANING_GUIDE,
    run: async (args) => {
      const a = args || {};
      if (!meaningAvailable()) {
        const r = { error: "Search by meaning is off (no embedding model in AI settings). Use find_in_documents for exact words." };
        return { result: r, step: { text: "Search by meaning is off" } };
      }
      const r = await meaningSearch(a.query, { ref: a.document });
      return { result: r, step: { text: `Searched by meaning for “${a.query}”: ${plural(r.hits.length, "page")}${r.missing ? ` (${r.missing} passages still indexing)` : ""}` } };
    }
  });
})();
