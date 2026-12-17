// Agent tool for gathering the trial errors (#741): same list, picks and hand-off to the motion for new trial as the window.
(function () {
  AgentTools.register({
    name: "trial_errors",
    description: "After the verdict, gather the errors at trial for a motion for new trial or an appeal: overruled objections, excluded evidence, refused jury instructions, " +
      "directed verdict grounds, answers to jury notes, with whether each looks preserved; pick ones to raise and send them as new trial grounds.",
    parameters: {
      type: "object",
      properties: {
        pick: { type: "array", items: { type: "object", properties: { ref: { type: "string" }, picked: { type: "boolean" }, why: { type: "string" }, cite: { type: "string" } }, required: ["ref"] } },
        sendToNewTrial: { type: "boolean", description: "Add the picked errors as grounds to a motion for new trial" }
      }
    },
    edits: true,
    subagents: true,
    guide: "After a verdict, use trial_errors to list preserved errors and send the picked ones to a motion for new trial.",
    run: async (args, ctx) => {
      const T = TrialErrors, o = teOpts(), picks = Array.isArray(args.pick) ? args.pick : [];
      let sent = null;
      if (picks.length || args.sendToNewTrial) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        const refs = new Set(T.list(caseData, o).map(r => r.ref));
        for (const p of picks) { if (!refs.has(p.ref)) return ctx.fail(`No trial error ${p.ref}.`); const { ref, ...f } = p; T.set(caseData, ref, { picked: true, ...f }); }
        if (args.sendToNewTrial) { sent = T.sendToNewTrial(caseData, { judgmentOn: teJudgmentOn(), opts: o }); if (sent.error) return ctx.fail(sent.error); }
        saveCaseState();
      }
      return { result: { errors: T.list(caseData, o), counts: T.counts(caseData, o), sent, appealList: T.appealText(caseData, o), warnings: T.warnings(caseData, o), note: "This is information, not legal advice." },
        step: { text: sent ? `Added ${sent.added} ground(s) to the motion for new trial` : "Gathered the trial errors" } };
    }
  });
})();
