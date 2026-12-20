// Example plugin (see docs/PLUGINS.md). It adds one read-only agent tool and one document template through
// OpenCasePlugins, the same way a built-in feature registers them, so SuperSuit can list and turn them off.
(function () {
  const words = text => (String(text || "").match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) || []).length;

  /** Counts words on each page of the documents whose label matches (or all of them) */
  function countWords(caseData, label) {
    const want = String(label || "").trim().toLowerCase();
    const docs = CaseDocs.entries(caseData).filter(e => !want || String(e.doc.id || "").toLowerCase() === want);
    return docs.map(e => {
      const pages = (e.doc.pages || []).map(p => words(p.textExtract || p.rawText));
      return { label: e.doc.id || e.doc.name || "", name: e.doc.name || "", pages: pages.length, words: pages.reduce((a, b) => a + b, 0) };
    });
  }

  OpenCasePlugins.registerTool({
    name: "count_words",
    description: "Counts the words in a document (by label, such as Exhibit 3) or in every document in the case.",
    parameters: { type: "object", properties: { label: { type: "string", description: "A document label; leave out for all" } } },
    edits: false,
    guide: "count_words counts the words in a document or all documents (from the example plugin).",
    run: async args => {
      const docs = countWords(caseData, args && args.label);
      if (args && args.label && !docs.length) return { result: { error: `No document ${args.label}.` } };
      return { result: { ok: true, documents: docs, total: docs.reduce((a, d) => a + d.words, 0) }, step: `Counted words in ${docs.length} document${docs.length === 1 ? "" : "s"}` };
    }
  });

  OpenCasePlugins.addTemplate({
    id: "example-cover-letter",
    phase: "pre-litigation",
    title: "Cover letter (example plugin)",
    description: "A short letter to send papers with. Added by the example plugin.",
    format: "letter",
    inputs: [{ id: "to", label: "Who it's to" }, { id: "papers", label: "What's enclosed", multiline: true }],
    sections: [
      { id: "body", heading: "", build: c => c.w.plain(`Dear ${c.val(c.inputs.to, "Sir or Madam")},`) + c.w.p(`Enclosed please find: ${c.val(c.inputs.papers, "list the enclosed papers")}.`) }
    ]
  });

  // For the plugin's own test (test/example-plugin.test.js)
  if (typeof module === "object" && module.exports) module.exports = { words, countWords };
})();
