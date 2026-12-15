// Agent tool: compare_documents (issue #348), the same comparison as Evidence → Compare two documents
AgentTools.register({
  name: "compare_documents",
  description: "Compare two documents or exhibits (for example two versions of a contract or lease) word by word and list what was changed, added, removed or moved, with the pages in each. Optionally save changes to the chronology.",
  parameters: {
    type: "object", required: ["a", "b"],
    properties: {
      a: { type: "string", description: "The first (older) document, e.g. 'Exhibit 2'" },
      b: { type: "string", description: "The second (newer) document" },
      aFrom: { type: "integer" }, aTo: { type: "integer" }, bFrom: { type: "integer" }, bTo: { type: "integer" },
      ignoreCase: { type: "boolean" }, ignorePunctuation: { type: "boolean" },
      save: { type: "array", items: { type: "integer" }, description: "Numbers (from an earlier call's changes list, starting at 1) of the changes to save as chronology facts" }
    }
  },
  edits: true,
  subagents: true,
  guide: "compare_documents finds what changed between two versions of a document, with page cites; save: [n] puts a change in the chronology.",
  run: async (args, ctx) => {
    let r;
    try { r = compareCaseDocuments(args); } catch (e) { return ctx.fail(e.message); }
    const sum = DocCompare.summary(r, r.labelA, r.labelB);
    const saved = [];
    if (Array.isArray(args.save) && args.save.length) {
      const changes = r.hunks.filter(h => h.type !== "same" && !(h.type === "moved" && !h.a.words));
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      for (const n of args.save) { const h = changes[n - 1]; if (h) saved.push(saveComparisonFact(h, r.labelA, r.labelB)); }
    }
    return { result: { ...sum, changes: sum.changes.map((c, i) => ({ n: i + 1, ...c })), saved }, step: `Compared ${r.labelA} with ${r.labelB}: ${sum.changes.length + sum.more} change${sum.changes.length + sum.more === 1 ? "" : "s"}${saved.length ? `, saved ${saved.filter(s => !s.error).length}` : ""}` };
  }
});
