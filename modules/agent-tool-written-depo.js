// Agent tool for depositions upon written questions (#671): the same questions, dates, notice and transcript as the window.
(function () {
  AgentTools.register({
    name: "written_deposition",
    rules: ["US", "GA"],
    description: "Deposition by written questions (Rule 31), a low-cost way to question a witness or a records custodian through a court reporter: " +
      "adds the witness, suggests direct questions (business-records foundation, the witness's facts, exhibits to identify), tracks cross, redirect " +
      "and recross dates, drafts the notice, and turns the answers into a citable transcript.",
    parameters: {
      type: "object",
      properties: {
        id: { type: "string", description: "WD1. Omit with deponent to add one; omit both to list." },
        deponent: { type: "string" }, custodian: { type: "boolean" }, organization: { type: "string" }, records: { type: "string" }, officer: { type: "string" },
        servedOn: { type: "string" }, crossOn: { type: "string" }, redirectOn: { type: "string" }, answeredOn: { type: "string" },
        direct: { type: "array", items: { type: "string" } }, cross: { type: "array", items: { type: "string" } },
        answers: { type: "array", items: { type: "string" }, description: "Answers in question order across rounds" },
        suggest: { type: "boolean", description: "Add suggested direct questions" }, exhibits: { type: "array", items: { type: "string" } },
        draft: { type: "boolean", description: "Draft the notice" }, transcript: { type: "boolean", description: "Add the answers as a transcript" }
      }
    },
    edits: true,
    subagents: true,
    guide: "For a deposition by written questions or authenticating records through a custodian, use written_deposition.",
    run: async (args, ctx) => {
      const law = wdLaw();
      const view = w => ({ ...w, schedule: WrittenDepo.schedule(w, { law }), missing: WrittenDepo.missing(w, { law }) });
      if (!args.id && !args.deponent) return { result: { written: WrittenDepo.list(caseData).map(view) }, step: { text: "Listed written depositions" } };
      const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
      const keys = ["deponent", "custodian", "organization", "records", "officer", "servedOn", "crossOn", "redirectOn", "answeredOn", "direct", "cross", "answers"];
      const fields = Object.fromEntries(keys.filter(k => args[k] != null).map(k => [k, args[k]]));
      const out = args.id ? WrittenDepo.edit(caseData, args.id, fields) : WrittenDepo.add(caseData, fields);
      if (out.error) return ctx.fail(out.error);
      const id = out.written.id;
      if (args.suggest) WrittenDepo.draftDirect(caseData, id, { exhibits: args.exhibits || [], law });
      let drafted = null, transcript = null;
      if (args.draft) { drafted = draftWrittenDepo(id); if (drafted.error) return ctx.fail(drafted.error); }
      if (args.transcript) { const t = WrittenDepo.addTranscript(caseData, id); if (t.error) return ctx.fail(t.error); transcript = t.exhibit.id; }
      saveCaseState();
      return { result: { ...view(WrittenDepo.find(caseData, id)), drafted, transcript, note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted ${drafted.title}` : transcript ? `Added the transcript ${transcript}` : `${id}: ${out.written.deponent}` } };
    }
  });
})();
