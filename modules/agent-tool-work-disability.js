// Agent tool for disability benefits through work, the same as Disability benefits through work in the menu (#1000)
(function () {
  AgentTools.register({
    name: "work_disability",
    description: "Long-term or short-term disability insurance through an employer (an ERISA plan) was denied or stopped: the 180-day plan appeal, the claim file, building the record, the plan's decision time and the deadline to sue. " +
      "Records the plan, denial, evidence and dates, and drafts a claim file request, the appeal letter and a request for more time.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ plan, administrator, employer, claimNo, kind: ltd|std|both, lastWorked, monthly (dollars), ssdi: none|applied|approved|denied, denialOn, reason: proof|own|any|preexisting|mental|surveillance|review|ended|other, appealBy, fileAskedOn, fileReceivedOn, appealedOn, extended (boolean), decisionOn, result: approved|denied, suitBy }" },
      add_evidence: { type: "object", description: "{ what, source, dated, sentOn }" },
      mark_sent: { type: "object", description: "{ id: E1, on: YYYY-MM-DD }" },
      draft: { type: "string", enum: ["file", "appeal", "extension"] } } },
    edits: true,
    guide: "work_disability tracks an employer disability plan (ERISA) denial and appeal and drafts the claim file request, the appeal and a request for more time.",
    run: async (args, ctx) => {
      const W = WorkDisability, steps = [];
      if (args.set || args.add_evidence || args.mark_sent || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = W.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the claim"); }
      if (args.add_evidence) { const r = W.addEvidence(caseData, args.add_evidence); if (r.error) return ctx.fail(r.error); steps.push(`Added evidence ${r.item.id}`); }
      if (args.mark_sent) { const r = W.markSent(caseData, args.mark_sent.id, args.mark_sent.on); if (r.error) return ctx.fail(r.error); steps.push(`Marked ${r.item.id} sent`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftWorkDisabilityDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: W.read(caseData), analysis: W.analysis(caseData), warnings: W.warnings(caseData), drafted, note: "Money is in cents. The denial letter's appeal date controls when it is later than 180 days. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
