// Agent tools for Testify (notes and the journal): search the notes, add one the user dictates (with when, where and
// who was there), and send a note on as a chronology fact or one of My statements, the same functions as the Testify
// window's buttons. The incident journal's tools (list_journal, add_journal_entry, journal_to_chronology) are these.
(function () {
  const docUid = label => {
    const ex = CaseDocs.exhibits(caseData).find(x => String(x.id).toLowerCase() === String(label).trim().toLowerCase());
    return ex ? journalExhibitUid(ex) : null;
  };
  AgentTools.register({
    name: "search_notes",
    description: "Searches the user's Testify notes: quick notes, memos, to-dos, #tags, and the journal or incident log (dated entries of what happened, where and who was there). Every word must appear. Filter by #tag, date range or person. Lists the tags too.",
    parameters: { type: "object", properties: { query: { type: "string" }, tag: { type: "string", description: "A tag without #, such as landlord or landlord/repairs" },
      from: { type: "string", description: "YYYY-MM-DD" }, to: { type: "string", description: "YYYY-MM-DD" }, person: { type: "string", description: "A name, or part of one" }, max: { type: "number" } } },
    edits: false,
    guide: "search_notes reads the user's Testify notes and journal (by words, #tag, dates or person); check them before asking the user something they may have written down.",
    run: async (args = {}) => {
      const notes = Testify.forAgent(caseData, { query: args.query || "", tag: args.tag || "", from: args.from || "", to: args.to || "", person: args.person || "", max: Math.min(100, Math.max(1, Number(args.max) || 30)) });
      return { result: { ok: true, count: notes.length, notes, tags: Testify.tags(caseData).slice(0, 40) } };
    }
  });

  AgentTools.register({
    name: "add_note",
    description: "Adds a Testify note in the user's own words (a memo, something they remembered, a to-do, a journal or incident entry), time-stamped and fingerprinted. For something that happened, give when (YYYY-MM-DDTHH:MM), where, who was there, and documents to attach by label. Use #tags in the text. Only write what the user said.",
    parameters: { type: "object", properties: { text: { type: "string" }, at: { type: "string", description: "When it happened, YYYY-MM-DDTHH:MM" }, where: { type: "string" },
      who: { type: "array", items: { type: "string" } }, exhibits: { type: "array", items: { type: "string" }, description: "Labels such as Exhibit 3" }, pinned: { type: "boolean" } }, required: ["text"] },
    edits: true,
    guide: "add_note saves something the user tells you as a Testify note, in their words, with #tags; for an event, with when, where and who was there.",
    run: async (args, ctx) => {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const missing = (args.exhibits || []).filter(l => !docUid(l));
      if (missing.length) return ctx.fail(`No ${missing.join(", ")} in the case.`);
      const out = await addTestifyNote({ text: args.text, pinned: !!args.pinned, at: args.at, where: args.where, who: args.who, files: (args.exhibits || []).map(docUid) }, { source: "agent" });
      if (out.error) return ctx.fail(out.error);
      return { result: { ok: true, id: out.note.id, tags: Testify.tagsOf(out.note.text) }, step: { text: `Note ${out.note.id} added to Testify` } };
    }
  });

  AgentTools.register({
    name: "send_note",
    description: "Sends Testify notes (journal entries too) on, like the note's buttons: to the chronology as a fact (to: fact) or to My statements (to: statement). Notes already sent there are skipped.",
    parameters: { type: "object", properties: { ids: { type: "array", items: { type: "string" }, description: "Note ids such as T3" }, to: { type: "string", enum: ["fact", "statement"] } }, required: ["ids", "to"] },
    edits: true,
    guide: "send_note turns Testify notes (by id) into chronology facts or My statements.",
    run: async (args, ctx) => {
      const ids = (args.ids || []).slice(0, 100);
      if (!ids.length) return ctx.fail("Name the notes, such as T3.");
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const results = [];
      for (const id of ids) { const out = await testifySend(id, args.to); results.push({ id, ...(out.error ? { error: out.error } : { ok: true }) }); }
      const sent = results.filter(r => r.ok).length;
      return { result: { ok: true, sent, results }, step: { text: `${sent} note${sent === 1 ? "" : "s"} sent to ${args.to === "fact" ? "the chronology" : "My statements"}` } };
    }
  });
})();
