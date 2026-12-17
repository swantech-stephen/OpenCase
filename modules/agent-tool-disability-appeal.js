// Agent tool for a Social Security disability appeal (#813), the same as Disability appeal in the menu
(function () {
  AgentTools.register({
    name: "disability_appeal",
    description: "Social Security disability (SSDI or SSI) appeal after a denial: each decision and the 60-day deadline for reconsideration, a hearing before an administrative law judge, the Appeals Council or federal court; the doctors, clinics and hospitals and whether their medical records were asked for, received and sent in; the 5-day evidence rule before the hearing; and drafts of records requests, the evidence letter and a hearing outline.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ claimant, claimNumber, program: ssdi|ssi|both, onsetOn, lastInsuredOn, hearingOn, office, conditions, workHistory, dailyLife }" },
      add_decision: { type: "object", description: "{ level: initial|reconsideration|hearing|council|court, decision: pending|denied|partial|approved|dismissed, noticeOn, receivedOn, appealedOn }" },
      update_decision: { type: "object", description: "{ id, ...fields as in add_decision }" },
      add_source: { type: "object", description: "{ name, address, kind: doctor|specialist|hospital|clinic|therapist|pharmacy|other, treats, from, to, requestedOn, receivedOn, submittedOn }" },
      update_source: { type: "object", description: "{ id, ...fields as in add_source }" },
      draft: { type: "string", enum: ["records", "evidence", "outline"], description: "Draft a medical records request, the evidence letter to the hearing office, or the hearing outline" },
      target: { type: "string", description: "For records: the source id (M1, M2…)" } } },
    edits: true,
    guide: "disability_appeal tracks SSDI/SSI appeal deadlines and medical records and drafts a hearing outline.",
    run: async (args, ctx) => {
      const D = DisabilityAppeal, steps = [];
      if (args.set || args.add_decision || args.update_decision || args.add_source || args.update_source || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = D.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the claim"); }
      if (args.add_decision) { const r = D.addDecision(caseData, args.add_decision); if (r.error) return ctx.fail(r.error); steps.push(`Added the ${D.LEVELS[r.decision.level].label.toLowerCase()}`); }
      if (args.update_decision) { const { id, ...f } = args.update_decision; const r = D.updateDecision(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${id}`); }
      if (args.add_source) { const r = D.addSource(caseData, args.add_source); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.source.name} (${r.source.id})`); }
      if (args.update_source) { const { id, ...f } = args.update_source; const r = D.updateSource(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.source.name}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftDisabilityDoc(args.draft, args.target); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { appeal: D.read(caseData), appeals: D.appeals(caseData), evidenceDue: D.evidenceDue(caseData), warnings: D.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
