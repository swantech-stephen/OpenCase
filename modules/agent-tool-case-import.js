// Agent tool for importing (issue #320): the user pastes docket text or a CSV export into the chat and the agent
// reads it with the same function as the Import window (case-import.js), previews it, and adds it when told to.
(function () {
  AgentTools.register({
    name: "import_records",
    description: "Reads docket entries (copied from PACER or a court portal, one dated entry per line, or a saved docket page's HTML) or a CSV export of contacts, events or a document index that the user pasted. Without accept it only previews what would be added; with accept: true it adds the rows that aren't already in the case (docket entries to the docket list and clerk calendar, events to the chronology, contacts to People).",
    parameters: { type: "object", properties: {
      text: { type: "string", description: "The pasted docket text, docket HTML or CSV" },
      name: { type: "string", description: "A file name hint such as docket.html or contacts.csv" },
      accept: { type: "boolean", description: "true to add the new rows; leave out to preview" } }, required: ["text"] },
    edits: true,
    guide: "import_records reads docket text or a CSV the user pastes; preview first, then call again with accept: true when the user agrees.",
    run: async (args, ctx) => {
      const r = CaseImport.readFile(caseData, { name: args.name || "", text: String(args.text || "") }, { roles: People.ROLES });
      if (r.error) return ctx.fail(r.error);
      const fresh = r.items.filter(i => !i.duplicate);
      const preview = r.items.slice(0, 60).map(i => ({ ...i, keep: undefined }));
      if (!args.accept) return { result: { ok: true, kind: r.kind, found: r.items.length, alreadyInCase: r.items.length - fresh.length, preview }, step: `Read ${r.items.length} ${CaseImport.KIND_LABEL[r.kind]} (preview)` };
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const side = PartySide.normalizeSide("", PartySide.defaultSide("timeline", caseData.partyRole, "manual"));
      const out = CaseImport.apply(caseData, r.kind, fresh, { side, people: People });
      saveCaseState(); renderAll();
      return { result: { ok: true, kind: r.kind, ...out }, step: `Imported ${out.added} ${CaseImport.KIND_LABEL[r.kind]}` };
    }
  });
})();
