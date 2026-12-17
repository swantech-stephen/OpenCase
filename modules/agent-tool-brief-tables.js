// Agent tool for the table of authorities and contents (#601): the same function as the editor's "Tables" button.
AgentTools.register({
  name: "brief_tables",
  description: "Make or update a brief's table of authorities (every case, statute and rule cited, with page numbers) and table of contents (its headings) and index of exhibits (each exhibit cited, what it is, the pages citing it). Lists them, or puts them at the top of the draft with insert: true.",
  parameters: {
    type: "object",
    properties: {
      draft: { type: "string", description: "The draft's title or id; empty means the open draft" },
      insert: { type: "boolean", description: "Put the tables into the draft (replaces tables already there). Otherwise just list them." },
      contents: { type: "boolean", description: "Include the table of contents (default true)" },
      authorities: { type: "boolean", description: "Include the table of authorities (default true)" },
      exhibits: { type: "boolean", description: "Include the index of exhibits (default true)" }
    }
  },
  edits: true,
  subagents: true,
  guide: "brief_tables: table of authorities, table of contents and index of exhibits for a draft brief; insert: true puts them in the draft.",
  run: async (args, ctx) => {
    const drafts = ctx.caseData.drafts || [];
    const q = String(args.draft || "").trim().toLowerCase();
    const draft = q ? drafts.find(d => d.id === args.draft) || drafts.find(d => String(d.title || "").toLowerCase() === q) || drafts.find(d => String(d.title || "").toLowerCase().includes(q))
      : drafts.find(d => d.id === activeDraftId) || drafts[drafts.length - 1];
    if (!draft) return ctx.fail(drafts.length ? `No draft called "${args.draft}". Drafts: ${drafts.map(d => d.title).join("; ")}` : "There are no drafts yet.");
    const opts = { contents: args.contents !== false, authorities: args.authorities !== false, exhibits: args.exhibits !== false };
    if (!args.insert) {
      const t = briefTables(draft.html, opts);
      return { result: t.text || "No headings or citations found in this draft.", step: `Tables for ${draft.title}: ${t.headings.length} headings, ${t.count} authorities` };
    }
    const claim = ctx.claimEdit();
    if (claim) return ctx.fail(claim);
    const r = insertBriefTables({ draftId: draft.id, ...opts });
    if (!r.ok) return ctx.fail(r.error);
    return { result: `${r.how === "updated" ? "Updated" : "Added"} the tables in "${draft.title}". Page numbers are estimated from the editor's page size; tell the person to check them against the printed copy.\n${r.text}`, step: `${r.how === "updated" ? "Updated" : "Added"} tables in ${draft.title}` };
  }
});
