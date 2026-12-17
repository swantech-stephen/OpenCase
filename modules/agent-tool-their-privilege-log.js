// Agent tools for Their privilege log (#615): the same reading, check and letter as the window's buttons.
(function () {
  const docText = doc => (Array.isArray(doc && doc.pages) ? doc.pages : []).map(p => String((p && (p.rawText || p.text || p.ocrText)) || "")).join("\n");
  AgentTools.register({
    name: "read_their_privilege_log",
    rules: ["US", "GA"],
    description: "Reads the other side's privilege log from a document in the case (by its name, e.g. \"Exhibit 12\") or pasted text, and saves its entries; a log that isn't a plain table is read by the model in chunks through the shared pool. Replaces any log read before.",
    parameters: { type: "object", properties: {
      document: { type: "string", description: "The document's name in the case." },
      text: { type: "string", description: "The log's text, when it isn't a document in the case." } } },
    edits: true,
    guide: "read_their_privilege_log loads their privilege log from a case document; then review_their_privilege_log checks it.",
    run: async (args, ctx) => {
      let text = String(args.text || ""), source = "Pasted log";
      if (args.document) {
        const found = DiscoveryAudit.findDocument(caseData, args.document);
        if (!found) return ctx.fail(`No document called ${args.document}. Use list_documents to see the names.`);
        text = docText(found.doc); source = found.label;
      }
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const out = await readTheirPrivilegeLog(text, { source, outside: ctx.inPool });
      if (out.error) return ctx.fail(out.error);
      return { result: { entries: out.entries.length, flagged: out.entries.filter(e => e.flags.length).length, usedAI: out.usedAI }, step: { text: `Read ${out.entries.length} privilege log entries from ${source}` } };
    }
  });
  AgentTools.register({
    name: "review_their_privilege_log",
    rules: ["US", "GA"],
    description: "Checks each entry of the other side's privilege log (already read): no author or recipients, a third party on it (possible waiver), a description that only says \"legal advice\", a date before their lawyer was involved, business records claimed as work product. Each flag cites the entry number. Read-only.",
    parameters: { type: "object", properties: { flagged_only: { type: "boolean" } } },
    edits: false,
    guide: "review_their_privilege_log lists their privilege log entries with what's deficient in each, by entry number.",
    run: async (args, ctx) => {
      const rows = TheirPrivilegeLog.review(caseData);
      if (!rows.length) return ctx.fail("No privilege log has been read yet. Use read_their_privilege_log first.");
      const st = TheirPrivilegeLog.letterStatus(caseData, { today: new Date().toISOString().slice(0, 10) });
      const list = rows.filter(r => !args.flagged_only || (r.flags.length && !r.resolved));
      return {
        result: { letter: st, entries: list.slice(0, 200).map(r => ({ entry: r.n, date: r.date, author: r.author, recipients: r.recipients, description: r.description.slice(0, 200), privilege: r.privilege, resolved: r.resolved, flags: r.flags.map(f => f.text) })) },
        step: { text: `Checked ${rows.length} privilege log entries; ${rows.filter(r => r.flags.length && !r.resolved).length} flagged` }
      };
    }
  });
  AgentTools.register({
    name: "draft_privilege_log_letter",
    rules: ["US", "GA"],
    description: "Drafts a deficiency letter to the other side listing the flagged privilege log entries by number and asking for an amended log. It only makes a draft.",
    parameters: { type: "object", properties: { respond_by: { type: "string", description: "The date to ask for a reply by, e.g. \"January 20, 2027\" (default: within 14 days)." } } },
    edits: true,
    guide: "draft_privilege_log_letter drafts the letter about the flagged privilege log entries; it sends nothing.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const out = draftPrivilegeLogLetter({ respondBy: args.respond_by || "" });
      if (out.error) return ctx.fail(out.error);
      return { result: { drafted: out.draft && out.draft.title, entries: out.count }, step: { text: `Drafted a letter about ${out.count} privilege log entries` } };
    }
  });
})();
