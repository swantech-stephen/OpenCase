// Agent tool for notes from the jury (#739): same log, suggestions, script and filing as the window.
(function () {
  AgentTools.register({
    name: "jury_notes",
    description: "Notes or questions from the jury during deliberations: log the note, suggest an answer (refer to the instructions, send only admitted exhibits, read back testimony), " +
      "record the judge's answer and our objection, deadlock or Allen charge warnings, a script and a filing for the record.",
    parameters: {
      type: "object",
      properties: {
        add: { type: "array", items: { type: "object", properties: { text: { type: "string", description: "The note word for word" }, day: { type: "string" }, time: { type: "string", description: "HH:MM" }, kind: { type: "string", enum: Object.keys(JuryNotes.KINDS) }, ours: { type: "string" } }, required: ["text"] } },
        edit: { type: "array", items: { type: "object", properties: { id: { type: "string" }, kind: { type: "string", enum: Object.keys(JuryNotes.KINDS) }, ours: { type: "string" }, court: { type: "string" }, objection: { type: "string" }, objectedOn: { type: "string" } }, required: ["id"] } },
        draft: { type: "boolean", description: "Draft the filing for the record" }
      }
    },
    edits: true,
    subagents: true,
    guide: "During deliberations, use jury_notes to log each jury note, propose an answer and record objections.",
    run: async (args, ctx) => {
      const J = JuryNotes, adds = Array.isArray(args.add) ? args.add : [], edits = Array.isArray(args.edit) ? args.edit : [];
      let drafted = null;
      if (adds.length || edits.length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        for (const a of adds) { const r = J.add(caseData, a); if (r.error) return ctx.fail(r.error); }
        for (const x of edits) { const { id, ...f } = x; const r = J.edit(caseData, id, f); if (r.error) return ctx.fail(r.error); }
        if (args.draft) drafted = draftJuryNotes();
        saveCaseState();
      }
      const notes = J.state(caseData).map(n => ({ ...n, status: J.status(n), suggestions: J.suggestions(caseData, n.id), script: J.scriptText(caseData, n.id) }));
      return { result: { notes, admittedExhibits: J.admitted(caseData), warnings: J.warnings(caseData), drafted, note: "This is information, not legal advice." },
        step: { text: drafted ? `Drafted: ${drafted.title}` : `Checked ${notes.length} jury note${notes.length === 1 ? "" : "s"}` } };
    }
  });
})();
