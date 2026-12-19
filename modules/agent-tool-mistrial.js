// Agent tool for asking for a mistrial (#746): same log, review, script and motion as the window.
(function () {
  AgentTools.register({
    name: "mistrial",
    description: "Ask for a mistrial when something prejudicial reaches the jury (insurance, a settlement offer, excluded evidence, juror misconduct, an outburst, improper argument): " +
      "log what happened, what was asked and the ruling, get what to say and the remedies, and draft the motion for mistrial.",
    parameters: {
      type: "object",
      properties: {
        add: { type: "object", properties: { kind: { type: "string", enum: Object.keys(Mistrial.KINDS) }, day: { type: "string" }, time: { type: "string" }, what: { type: "string" }, who: { type: "string" } }, required: ["what"] },
        update: { type: "object", properties: { id: { type: "string" }, objectedOn: { type: "string" }, curative: { type: "string", enum: ["requested", "given", "refused"] }, motionOn: { type: "string" }, ruling: { type: "string", enum: ["granted", "denied", "reserved"] }, renewedOn: { type: "string" } }, required: ["id"] },
        draft: { type: "string", description: "Event id (M1) to draft the written motion for" }
      }
    },
    edits: true,
    subagents: true,
    guide: "When something prejudicial reaches the jury, use mistrial to log it, get the script and draft the motion for mistrial.",
    run: async (args, ctx) => {
      const X = Mistrial, o = lawPartyOpts();
      let added = null, drafted = null;
      if (args.add || args.update || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (args.add) { const r = X.add(caseData, args.add); if (r.error) return ctx.fail(r.error); added = r.event; }
        if (args.update) { const { id, ...f } = args.update; const r = X.edit(caseData, id, f); if (r.error) return ctx.fail(r.error); }
        if (args.draft) { drafted = draftMistrialMotion(args.draft); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      const rows = X.review(caseData, o);
      return { result: { events: rows.map(r => ({ ...r, remedies: X.remedies(r.kind), script: X.scriptText(caseData, r.id, o) })), added, drafted, warnings: X.warnings(caseData, o), note: "This is information, not legal advice." },
        step: { text: drafted ? "Drafted the motion for mistrial" : added ? `Logged ${added.id}` : "Reviewed mistrial events" } };
    }
  });
})();
