// Agent tool for deposition errata (#657): the same review period, changes and sheet as the Errata window.
(function () {
  AgentTools.register({
    name: "prepare_errata",
    rules: ["US", "GA"],
    description: "After a deposition: read-and-sign review of the transcript. Records the review period (from when the transcript is available), " +
      "changes by page:line with a reason each (the original line is shown, and changes of substance are flagged), and drafts the errata sheet.",
    parameters: {
      type: "object",
      properties: {
        transcript: { type: "string", description: "Exhibit id of the marked transcript, e.g. 'Exhibit 9'. Omit to list transcripts." },
        reviewRequested: { type: "boolean" },
        availableOn: { type: "string", description: "YYYY-MM-DD the court reporter said the transcript was available" },
        days: { type: "number" },
        signedOn: { type: "string" },
        changes: { type: "array", items: { type: "object", properties: { ref: { type: "string", description: "page:line, e.g. 12:4" }, change: { type: "string" }, reason: { type: "string" } } } },
        remove: { type: "array", items: { type: "string" }, description: "page:line refs of changes to remove" },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "To review a deposition transcript and list corrections on an errata sheet, use prepare_errata.",
    run: async (args, ctx) => {
      if (!args.transcript) return { result: { transcripts: Depositions.transcripts(caseData).map(ex => ({ id: ex.id, witness: ex.deposition.witness, due: DepoErrata.dueOn(ex), changes: (ex.deposition.errata?.changes || []).length })) }, step: { text: "Listed transcripts" } };
      const ex = Depositions.find(caseData, args.transcript);
      if (!ex) return ctx.fail(`${args.transcript} isn't marked as a transcript.`);
      const editing = ["reviewRequested", "availableOn", "days", "signedOn"].some(k => args[k] != null) || (args.changes || []).length || (args.remove || []).length || args.draft;
      const problems = [];
      if (editing) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        DepoErrata.set(ex, Object.fromEntries(["reviewRequested", "availableOn", "days", "signedOn"].filter(k => args[k] != null).map(k => [k, args[k]])));
        (args.remove || []).forEach(r => DepoErrata.removeChange(ex, r));
        (args.changes || []).forEach(c => { const r = DepoErrata.addChange(ex, { page: c.ref, change: c.change, reason: c.reason }); if (r.error) problems.push(`${c.ref}: ${r.error}`); });
        saveCaseState();
      }
      const drafted = args.draft ? draftDepoErrata(ex.id) : null;
      const e = DepoErrata.state(ex);
      return { result: { transcript: ex.id, witness: ex.deposition.witness, due: DepoErrata.dueOn(ex), signedOn: e.signedOn || "",
        changes: e.changes.map(c => { const o = DepoErrata.original(ex, c.page, c.line); return { ref: `${c.page}:${c.line}`, reads: o, change: c.change, reason: c.reason, changesMeaning: DepoErrata.isSubstantive(o, c.change) }; }),
        problems, missing: DepoErrata.missing(ex), drafted, note: "Drafts only; check your court's rules on errata changes." },
        step: { text: drafted ? `Drafted ${drafted.title}` : `${ex.id}: ${e.changes.length} changes` } };
    }
  });
})();
