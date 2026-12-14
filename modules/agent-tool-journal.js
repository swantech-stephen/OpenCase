// Agent tools for the incident journal (issue #313): read it, add an entry, and turn entries into chronology facts,
// the same functions as the Incident journal window's buttons (open-incident-journal.js).
(function () {
  const clip = (t, n) => { const s = String(t || ""); return s.length > n ? `${s.slice(0, n)}…` : s; };
  const exhibitUid = label => {
    const ex = CaseDocs.exhibits(caseData).find(x => String(x.id).toLowerCase() === String(label).trim().toLowerCase());
    return ex ? journalExhibitUid(ex) : null;
  };

  AgentTools.register({
    name: "list_journal",
    description: "Reads the incident journal: dated entries of what happened, where, who was there and the exhibits attached, oldest first. Filter by date range or person.",
    parameters: { type: "object", properties: {
      from: { type: "string", description: "YYYY-MM-DD" }, to: { type: "string", description: "YYYY-MM-DD" },
      person: { type: "string", description: "A name, or part of one" } } },
    edits: false,
    guide: "list_journal reads the incident journal (the user's own dated record of events), filtered by dates or person.",
    run: async args => {
      const entries = IncidentJournal.filter(caseData, args || {});
      const inChron = new Set((caseData.timeline || []).map(t => t && t.journal).filter(Boolean));
      return { result: { ok: true, count: entries.length, entries: entries.slice(0, 200).map(e => ({
        id: e.id, at: e.at, text: clip(e.text, 1200), where: e.where, who: e.who,
        attached: (e.exhibits || []).map(journalExhibitLabel).filter(Boolean), edited: (e.history || []).length, inChronology: inChron.has(e.id) })) } };
    }
  });

  AgentTools.register({
    name: "add_journal_entry",
    description: "Adds an incident journal entry the user describes: what happened, when (YYYY-MM-DDTHH:MM), where, who was there, and exhibits to attach by label. It is time-stamped and fingerprinted. Only record what the user said happened.",
    parameters: { type: "object", properties: {
      text: { type: "string" }, at: { type: "string" }, where: { type: "string" },
      who: { type: "array", items: { type: "string" } }, exhibits: { type: "array", items: { type: "string" }, description: "Labels such as Exhibit 3" } }, required: ["text"] },
    edits: true,
    guide: "add_journal_entry records an event the user tells you about in their incident journal, in their words.",
    run: async (args, ctx) => {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const missing = (args.exhibits || []).filter(l => !exhibitUid(l));
      if (missing.length) return ctx.fail(`No ${missing.join(", ")} in the case.`);
      const out = await addJournalEntry({ ...args, exhibits: (args.exhibits || []).map(exhibitUid) });
      if (out.error) return ctx.fail(out.error);
      const text = `Journal ${out.entry.id} added (${out.entry.at.replace("T", " ")})`;
      return { result: { ok: true, id: out.entry.id, at: out.entry.at }, step: { text } };
    }
  });

  AgentTools.register({
    name: "journal_to_chronology",
    description: "Adds incident journal entries to the chronology as facts, citing their attached exhibits, like the Add to chronology button. Entries already there are skipped.",
    parameters: { type: "object", properties: { ids: { type: "array", items: { type: "string" }, description: "Entry ids such as J3" } }, required: ["ids"] },
    edits: true,
    guide: "journal_to_chronology turns journal entries (by id) into chronology facts that cite their attachments.",
    run: async (args, ctx) => {
      const ids = (args.ids || []).slice(0, 100);
      if (!ids.length) return ctx.fail("Name the entries, such as J3.");
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const results = ids.map(id => ({ id, ...journalToChronology(id) }));
      const added = results.filter(r => !r.error).length;
      const text = `${added} journal entr${added === 1 ? "y" : "ies"} added to the chronology`;
      return { result: { ok: true, added, results: results.map(r => r.error ? { id: r.id, error: r.error } : { id: r.id, event: r.index + 1 }) }, step: { text } };
    }
  });
})();
