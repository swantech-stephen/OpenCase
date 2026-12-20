// Agent tool for a verdict that's too high or too low (#747): same lines, comparison, motion and new trial ground as the window.
(function () {
  const dollars = v => (v == null ? v : typeof v === "number" ? v.toFixed(2) : String(v));
  AgentTools.register({
    name: "verdict_amount",
    description: "After the verdict, check whether the jury's award is too high or too low against the evidence (remittitur or additur): " +
      "awarded versus proved damages by category, the amount to ask for, the deadline, the motion, and a ground for the motion for new trial. " +
      "For when the jury gave too little or too much and the person wants to ask the judge to increase or reduce the award.",
    parameters: {
      type: "object",
      properties: {
        lines: { type: "array", description: "Categories (amounts in dollars); proved left out when the evidence has no figure", items: { type: "object", properties: { label: { type: "string" }, awarded: { type: "number" }, proved: { type: "number" }, cites: { type: "string" } }, required: ["label"] } },
        fromDamagesTable: { type: "boolean", description: "Add the damages table's categories first" },
        punitive: { type: "number", description: "Punitive damages awarded, in dollars" },
        judgmentOn: { type: "string", description: "YYYY-MM-DD" },
        verdictOn: { type: "string", description: "YYYY-MM-DD" },
        draft: { type: "boolean", description: "Draft the motion" },
        sendToNewTrial: { type: "boolean", description: "Add it as a ground to the motion for new trial" }
      }
    },
    edits: true,
    subagents: true,
    guide: "After a verdict, use verdict_amount to compare the award with the proved damages and ask for remittitur or additur.",
    run: async (args, ctx) => {
      const V = VerdictAmount, o = lawPartyOpts();
      const lines = Array.isArray(args.lines) ? args.lines : [];
      let drafted = null, sent = null;
      if (lines.length || args.fromDamagesTable || args.punitive != null || args.judgmentOn || args.verdictOn || args.draft || args.sendToNewTrial) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (args.fromDamagesTable) V.importDamages(caseData);
        for (const l of lines) {
          const f = { ...l, awarded: dollars(l.awarded), proved: l.proved == null ? null : dollars(l.proved) };
          if (!("awarded" in l)) delete f.awarded;
          const hit = V.state(caseData).lines.find(x => x.label.toLowerCase() === String(l.label || "").trim().toLowerCase());
          const r = hit ? V.setLine(caseData, hit.id, f) : V.addLine(caseData, { awarded: "0", ...f });
          if (r.error) return ctx.fail(r.error);
        }
        const set = {};
        if (args.punitive != null) set.punitive = dollars(args.punitive);
        if (args.judgmentOn) set.judgmentOn = args.judgmentOn;
        if (args.verdictOn) set.verdictOn = args.verdictOn;
        V.set(caseData, set);
        if (args.draft) { drafted = draftVerdictAmountMotion(); if (drafted.error) return ctx.fail(drafted.error); }
        if (args.sendToNewTrial) { sent = V.sendToNewTrial(caseData, o); if (sent.error) return ctx.fail(sent.error); }
        saveCaseState();
      }
      const a = V.analyze(caseData, o);
      return { result: { ...a, awardedText: V.money(a.awarded), targetText: V.money(a.target), deadline: V.deadline(caseData, o), drafted, sent, warnings: V.warnings(caseData, o), note: "This is information, not legal advice." },
        step: { text: drafted ? `Drafted ${drafted.title}` : sent ? "Added the damages ground to the motion for new trial" : a.kind ? `Checked the award: ${a.kind} to ${V.money(a.target)}` : "Checked the award" } };
    }
  });
})();
