// Agent tools for Testify (quick notes): search the notes, add one the user dictates, and send a note on as a
// chronology fact, one of My statements or a journal entry, the same functions as the Testify window's buttons.
(function () {
  AgentTools.register({
    name: "search_notes",
    description: "Searches the user's Testify notes (quick notes, memos, jotted thoughts, to-dos, #tags): every word must appear. Filter by #tag. Lists the tags too.",
    parameters: { type: "object", properties: { query: { type: "string" }, tag: { type: "string", description: "A tag without #, such as landlord or landlord/repairs" }, max: { type: "number" } } },
    edits: false,
    guide: "search_notes reads the user's Testify quick notes (by words or #tag); check them before asking the user something they may have jotted down.",
    run: async (args = {}) => {
      const notes = Testify.forAgent(caseData, { query: args.query || "", tag: args.tag || "", max: Math.min(100, Math.max(1, Number(args.max) || 30)) });
      return { result: { ok: true, count: notes.length, notes, tags: Testify.tags(caseData).slice(0, 40) } };
    }
  });

  AgentTools.register({
    name: "add_note",
    description: "Adds a Testify quick note in the user's own words (a memo, something they remembered, a to-do), time-stamped and fingerprinted. Use #tags in the text. Only write what the user said.",
    parameters: { type: "object", properties: { text: { type: "string" }, pinned: { type: "boolean" } }, required: ["text"] },
    edits: true,
    guide: "add_note saves something the user tells you as a Testify quick note, in their words, with #tags.",
    run: async (args, ctx) => {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const out = await addTestifyNote({ text: args.text, pinned: !!args.pinned }, { source: "agent" });
      if (out.error) return ctx.fail(out.error);
      return { result: { ok: true, id: out.note.id, tags: Testify.tagsOf(out.note.text) }, step: { text: `Note ${out.note.id} added to Testify` } };
    }
  });

  AgentTools.register({
    name: "send_note",
    description: "Sends Testify notes on, like the note's buttons: to the chronology as a fact (to: fact), to My statements (to: statement) or to the incident journal (to: journal). Notes already sent there are skipped.",
    parameters: { type: "object", properties: { ids: { type: "array", items: { type: "string" }, description: "Note ids such as T3" }, to: { type: "string", enum: ["fact", "statement", "journal"] } }, required: ["ids", "to"] },
    edits: true,
    guide: "send_note turns Testify notes (by id) into chronology facts, My statements or journal entries.",
    run: async (args, ctx) => {
      const ids = (args.ids || []).slice(0, 100);
      if (!ids.length) return ctx.fail("Name the notes, such as T3.");
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const results = [];
      for (const id of ids) { const out = await testifySend(id, args.to); results.push({ id, ...(out.error ? { error: out.error } : { ok: true }) }); }
      const sent = results.filter(r => r.ok).length;
      return { result: { ok: true, sent, results }, step: { text: `${sent} note${sent === 1 ? "" : "s"} sent to ${args.to === "fact" ? "the chronology" : args.to === "statement" ? "My statements" : "the journal"}` } };
    }
  });
})();
