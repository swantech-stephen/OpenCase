// Agent tool: find_contradictions. What Evidence → Find contradictions does (open-contradictions.js): the AI compares
// the other side's statements (their discovery answers, their answer, transcripts) with each other and with the
// evidence, and keeps only findings that quote the case word for word. Findings wait in Find contradictions for the
// person to put on the case board, send to a deposition outline, or dismiss.
AgentTools.register({
  name: "find_contradictions",
  description: "Find contradictions for impeachment: compares the other side's statements (discovery answers, their answer to the complaint, " +
    "deposition transcripts) with each other and with the evidence, and lists the ones that can't both be true, each quoted word for word. " +
    "Findings wait under Evidence → Find contradictions.",
  parameters: { type: "object", properties: {} },
  edits: true,
  guide: "find_contradictions scans their statements for contradictions; findings wait under Evidence → Find contradictions for the user.",
  run: async (args, ctx) => {
    const theirs = Contradictions.statements(caseData).filter(s => s.side === "theirs").length;
    if (!theirs) return ctx.fail("No statements from the other side yet: their discovery answers, answer or a transcript.");
    const blocked = ctx.claimEdit();
    if (blocked) return ctx.fail(blocked);
    const out = await findContradictions(null, { outside: ctx.inPool });
    const open = Contradictions.open(caseData).length;
    return {
      result: { found: out.added.length, dropped: out.dropped.length, open, parts: out.batches, failedParts: out.failed,
        findings: out.added.slice(0, 8).map(f => ({ a: f.a && f.a.cite, b: f.b && f.b.cite, why: f.why })) },
      step: { text: `Compared ${theirs} of their statements in ${out.batches} part${out.batches === 1 ? "" : "s"}: ${out.added.length} new contradiction${out.added.length === 1 ? "" : "s"}` }
    };
  }
});
