// Agent tool for a health insurance denial (#860), the same as Health insurance denial in the menu
(function () {
  AgentTools.register({
    name: "health_appeal",
    description: "Health insurance denial: my health plan or insurance denied prior authorization, a treatment, surgery, a prescription drug or a medical claim as not medically necessary. Job-based, marketplace, Medicaid managed care or Medicare Advantage / Part D. " +
      "Counts the time to appeal and the plan's time to decide, expedited (urgent) appeals, and the next step: external review, a state fair hearing or independent review. Drafts a request for the claim file, the appeal letter and the external review request.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ planKind: employer|marketplace|medicaid|medicareAdvantage, request: preService|claim|drug, plan, memberId, item, reason, provider, urgent (true/false), denialOn, fileAskedOn, doctorLetterOn, internalFiledOn, internalDecisionOn, internalResult: approved|denied, externalFiledOn, externalResult: approved|denied, notes }" },
      draft: { type: "string", enum: ["file", "appeal", "external"], description: "Draft the claim file request, the appeal letter or the next review request" } } },
    edits: true,
    guide: "health_appeal handles a health plan's denial: appeal windows, expedited appeals, external review and drafts. Medical bill errors are medical_bills.",
    run: async (args, ctx) => {
      const H = HealthAppeal, steps = [];
      if (args.set || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = H.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the health insurance appeal"); saveCaseState(); }
      let drafted = null;
      if (args.draft) { const r = draftHealthAppealDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: H.read(caseData), dates: H.dates(caseData), warnings: H.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
