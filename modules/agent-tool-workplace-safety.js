// Agent tool for a workplace safety complaint (OSHA) and retaliation, the same as the menu panel (#1040)
(function () {
  AgentTools.register({
    name: "workplace_safety",
    description: "Unsafe conditions at work: report a hazard to OSHA, a blocked fire exit or missing guard the boss won't fix, an injury at work, or being fired or having hours cut after reporting safety problems (30-day OSHA retaliation deadline). " +
      "Records hazards, reports and retaliation and drafts an OSHA complaint, a retaliation worksheet or a letter to the employer.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ employer, worksite, statePlan, toldEmployerOn, oshaFiledOn, oshaCase, inspectionOn, imminent, confidential, adverse, adverseOn, retaliationFiledOn }" },
      add_hazard: { type: "object", description: "{ what, where, since, injuries, fixed }" },
      update_hazard: { type: "object", description: "{ id, what, where, since, injuries, fixed }" },
      remove_hazard: { type: "string", description: "A hazard id like H1" },
      draft: { type: "string", enum: ["complaint", "retaliation", "employer"] } } },
    edits: true,
    guide: "workplace_safety tracks workplace hazards, OSHA reports and retaliation and drafts an OSHA complaint, a retaliation worksheet or a hazard letter.",
    run: async (args, ctx) => {
      const W = WorkplaceSafety, steps = [];
      if (["set", "add_hazard", "update_hazard", "remove_hazard", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = W.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the record"); }
      if (args.add_hazard) { const r = W.addHazard(caseData, args.add_hazard); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_hazard) { const r = W.updateHazard(caseData, args.update_hazard.id, args.update_hazard); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (args.remove_hazard) { const r = W.removeHazard(caseData, args.remove_hazard); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove_hazard}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftWorkplaceSafetyDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: W.read(caseData), analysis: W.analysis(caseData), warnings: W.warnings(caseData), drafted, note: "Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
