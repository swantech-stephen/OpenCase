// Agent tools for appeals (issue #317): read the appeal's deadline, record and brief checks; add documents to the
// record. They call the same functions as the Appeal window.
AgentTools.register({
  name: "get_appeal",
  description: "The appeal: the notice of appeal deadline (counted from the judgment's entry under the court's rules), the record on appeal's index with R. page numbers, and the brief's word count and citation checks.",
  parameters: { type: "object", properties: {} },
  edits: false,
  guide: "get_appeal: the notice of appeal deadline, the record on appeal (cite pages as R. 12) and the brief's checks.",
  run: async () => {
    const dl = Appeals.noticeDeadline(caseData);
    const { entries, missing, total } = Appeals.layout(caseData);
    const check = Appeals.checkBrief(caseData);
    return {
      result: {
        deadline: dl ? (dl.missing ? "This court's notice of appeal period isn't on record; check the rules." : { due: dl.due, rule: dl.cite, filed: dl.filed || null, steps: dl.steps }) : "No judgment date entered.",
        record: entries.map(e => ({ tab: e.tab, document: e.label, title: e.title, pages: `R. ${e.from}-${e.to}` })),
        recordPages: total, missingItems: missing.length,
        brief: { words: check.words, limit: check.limit, over: check.over, badCites: check.badCites, uncitedFacts: check.uncited.length }
      }
    };
  }
});

AgentTools.register({
  name: "add_to_appeal_record",
  description: "Adds documents to the record on appeal, in order. Each item names a document as citations do (\"Exhibit 3\", \"Answer\", \"Complaint\", \"Discovery 2\") and optionally its pages (\"1-3, 7\"; all when left out). Returns the record's index with R. page numbers.",
  parameters: {
    type: "object",
    properties: {
      documents: { type: "array", items: { type: "object", properties: { document: { type: "string" }, pages: { type: "string" } }, required: ["document"] } }
    },
    required: ["documents"]
  },
  edits: true,
  guide: "add_to_appeal_record: put filings, orders, exhibits and transcripts in the record on appeal (with page ranges).",
  run: async (args, ctx) => {
    const list = Array.isArray(args.documents) ? args.documents : [];
    const docs = Appeals.documents(caseData);
    const items = [];
    const unknown = [];
    for (const it of list) {
      const t = ExhibitRef.resolve(caseData, String(it.document || ""));
      const d = t && docs.find(x => x.kind === t.kind && x.index === t.index);
      if (!d) { unknown.push(it.document); continue; }
      items.push({ doc: d.doc, pages: Appeals.parsePages(it.pages) });
    }
    if (!items.length) return ctx.fail(`None of these documents is in the case: ${unknown.join(", ")}.`);
    { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
    const { entries, total } = addToAppealRecord(items);
    return {
      result: { record: entries.map(e => ({ tab: e.tab, document: e.label, pages: `R. ${e.from}-${e.to}` })), recordPages: total, unknown },
      step: { text: `Added ${items.length} document${items.length === 1 ? "" : "s"} to the record on appeal (${total} pages)` }
    };
  }
});
