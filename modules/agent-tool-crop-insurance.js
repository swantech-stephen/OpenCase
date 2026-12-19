// Agent tool for crop and livestock insurance losses, the same as Records → Crop and livestock insurance (#1089)
(function () {
  AgentTools.register({
    name: "crop_insurance",
    description: "Crop or livestock insurance loss on a farm (hail, drought, flood, freeze, disease, price drop, animal deaths): the policy and agent, notice of damage, the adjuster's appraisals, production records, " +
      "the claim decision and payment. Drafts a notice of loss, a request for the adjuster's worksheets and a written disagreement with the decision.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ insurer, policy, agent, agentContact }" },
      add_loss: { type: "object", description: "{ crop, unit, cause: hail|drought|excess-moisture|freeze|wind|fire|disease|wildlife|price|death|other, lossOn, discoveredOn, noticeHours (from the policy), noticeOn, notes }" },
      update_loss: { type: "object", description: "{ id: L1, ...same fields, destroyedOn, decision: pending|paid|partial|denied, decisionOn, paid (dollars), disagreeDays (from the decision letter), fieldIds }" },
      add_appraisal: { type: "object", description: "{ loss: L1, on, adjuster, expected, appraised, notes }" },
      draft: { type: "object", description: "{ id: L1, which: notice|worksheets|disagree }" } } },
    edits: true,
    guide: "crop_insurance tracks a farm's crop or livestock insurance loss (notice, appraisals, decision) and drafts the notice, worksheet request and disagreement.",
    run: async (args, ctx) => {
      const C = CropInsurance, steps = [];
      if (args.set || args.add_loss || args.update_loss || args.add_appraisal || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { C.set(caseData, args.set); steps.push("Updated the policy"); }
      let added = null;
      if (args.add_loss) { const r = C.addLoss(caseData, args.add_loss); if (r.error) return ctx.fail(r.error); added = r.loss.id; steps.push(`Added loss ${added}`); }
      if (args.update_loss) { const { id, ...f } = args.update_loss; const r = C.updateLoss(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${id}`); }
      if (args.add_appraisal) { const { loss, ...f } = args.add_appraisal; const r = C.addAppraisal(caseData, loss || added, f); if (r.error) return ctx.fail(r.error); steps.push(`Added appraisal ${r.appraisal.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftCropInsuranceDoc(args.draft.id, args.draft.which); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: C.read(caseData), analysis: C.analysis(caseData), warnings: C.warnings(caseData), added, drafted, note: "Notice and disagreement periods come from the user's policy and letters; never assume them. Paid is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
