// Agent tool for FEMA disaster assistance, the same as Disaster assistance (FEMA) in the menu (#958)
(function () {
  AgentTools.register({
    name: "disaster_aid",
    description: "FEMA disaster assistance after a hurricane, flood, wildfire or tornado: the registration, each decision letter (ineligible, amount too low), the reason in plain words (insurance not settled, ownership or occupancy not proven, identity, insufficient damage), and the 60-day appeal. " +
      "Records decision letters and drafts the appeal letter or a request for a copy of the FEMA file. (An insurance claim itself: use insurance_claim.)",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ registrationId, disasterNo, name, address, appliedOn, inspectedOn, insurer, insuranceDecisionOn, insuranceSentOn, fileRequestedOn, notes }" },
      add_decisions: { type: "array", items: { type: "object" }, description: "[{ letterOn (YYYY-MM-DD), program: housing|other-needs|rental|hazard-mitigation|other, result: eligible|partial|ineligible|pending, amount (dollars), reason: insurance|ownership|occupancy|identity|damage|duplicate|no-contact|other, details }]" },
      update_decision: { type: "object", description: "{ id, ...fields } e.g. { id: 'D1', appealedOn: '2026-12-01' }" },
      remove_decision: { type: "string" },
      draft: { type: "string", enum: ["appeal", "file"] },
      decision_id: { type: "string", description: "For draft appeal: which decision (D1...)" } } },
    edits: true,
    guide: "disaster_aid tracks FEMA decision letters and their 60-day appeals and drafts the appeal or a file request.",
    run: async (args, ctx) => {
      const D = DisasterAid, steps = [];
      if (args.set || args.add_decisions || args.update_decision || args.remove_decision || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = D.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the registration"); }
      for (const x of Array.isArray(args.add_decisions) ? args.add_decisions : []) { const r = D.addDecision(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_decisions?.length) steps.push(`Added ${args.add_decisions.length} decision letter${args.add_decisions.length === 1 ? "" : "s"}`);
      if (args.update_decision) { const { id, ...f } = args.update_decision; const r = D.updateDecision(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${id}`); }
      if (args.remove_decision) { const r = D.removeDecision(caseData, args.remove_decision); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove_decision}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftDisasterAidDoc(args.draft, args.decision_id || ""); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const rec = D.read(caseData);
      return { result: { record: rec, status: rec.decisions.map(x => ({ id: x.id, ...D.status(x) })), warnings: D.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
