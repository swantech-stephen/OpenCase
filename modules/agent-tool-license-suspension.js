// Agent tool for a driver's license suspension, the same as Driver's license suspended in the menu (#988)
(function () {
  AgentTools.register({
    name: "license_suspension",
    description: "A driver's license was suspended or revoked by the DMV (unpaid tickets or a missed court date, no insurance, points, a DUI arrest or refused test, unpaid child support, a medical review). " +
      "Records the notice, reason, hearing deadline and outcome, the suspension's length and the reinstatement checklist, and drafts a hearing request, a records request and a restricted (hardship) license letter.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ state, licenseNo, reasonKind: unpaid|insurance|points|dui|support|medical|other, reason, noticeOn, effectiveOn, lengthDays, hearingDays, hearingAskedOn, hearingOn, outcome: pending|won|restricted|lost, need, fee (dollars), sr22: yes|no }" },
      add_step: { type: "string", description: "A reinstatement step to add to the checklist" },
      suggest_steps: { type: "boolean", description: "Add the usual reinstatement steps for the reason" },
      done_step: { type: "string", description: "Step id (S1) to mark done" },
      draft: { type: "string", enum: ["hearing", "records", "hardship"] } } },
    edits: true,
    guide: "license_suspension tracks a DMV license suspension, the hearing deadline and reinstatement, and drafts the hearing request, records request and hardship letter.",
    run: async (args, ctx) => {
      const L = LicenseSuspension, steps = [];
      if (args.set || args.add_step || args.suggest_steps || args.done_step || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = L.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the suspension"); }
      if (args.suggest_steps) { const t = L.read(caseData), add = L.suggestedSteps(t.reasonKind).filter(s => !t.steps.some(x => x.what === s)); add.forEach(what => L.addStep(caseData, { what })); steps.push(`Added ${add.length} usual steps`); }
      if (args.add_step) { const r = L.addStep(caseData, { what: args.add_step }); if (r.error) return ctx.fail(r.error); steps.push(`Added step ${r.item.id}`); }
      if (args.done_step) { const r = L.setStep(caseData, args.done_step, true); if (r.error) return ctx.fail(r.error); steps.push(`Marked ${args.done_step} done`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftLicenseSuspensionDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: L.read(caseData), analysis: L.analysis(caseData), warnings: L.warnings(caseData), drafted, note: "The hearing window is an estimate unless hearingDays is set from the notice. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
