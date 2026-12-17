// Agent tool for a public benefits fair hearing (#814), the same as Benefits fair hearing in the menu
(function () {
  AgentTools.register({
    name: "benefits_hearing",
    description: "Public benefits fair hearing when SNAP (food stamps), Medicaid, TANF, child care or housing assistance (Section 8) was denied, reduced, ended or an overpayment claimed: each notice, the deadline to ask for a hearing, the earlier date to ask so benefits continue during the appeal, the case file, the proof to gather, and drafts of the hearing request, the case file request and a hearing statement.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ name, address, agency, agencyAddress, caseNumber, fileRequestedOn, fileReceivedOn }" },
      add_notice: { type: "object", description: "{ program: snap|medicaid|tanf|housing|childcare|other, action: denied|reduced|ended|overpayment|other, noticeOn, effectiveOn, reason, amount, requestDays, keepBenefits }" },
      update_notice: { type: "object", description: "{ id, requestedOn, hearingOn, result: pending|won|lost|settled|withdrawn, ...fields as in add_notice }" },
      add_proof: { type: "object", description: "{ what, have }" },
      draft: { type: "string", enum: ["request", "file", "statement"], description: "Draft the hearing request, the case file request, or the hearing statement" },
      target: { type: "string", description: "For request or statement: the notice id (N1, N2…)" } } },
    edits: true,
    guide: "benefits_hearing tracks benefit notices and fair hearing deadlines (including keeping benefits during the appeal) and drafts the request.",
    run: async (args, ctx) => {
      const B = BenefitsHearing, steps = [];
      if (args.set || args.add_notice || args.update_notice || args.add_proof || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = B.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the details"); }
      if (args.add_notice) { const r = B.addNotice(caseData, args.add_notice); if (r.error) return ctx.fail(r.error); steps.push(`Added the ${B.PROGRAMS[r.notice.program].label} notice (${r.notice.id})`); }
      if (args.update_notice) { const { id, ...f } = args.update_notice; const r = B.updateNotice(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${id}`); }
      if (args.add_proof) { const r = B.addProof(caseData, args.add_proof); if (r.error) return ctx.fail(r.error); steps.push(`Added proof: ${r.proof.what}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftBenefitsDoc(args.draft, args.target); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { hearing: B.read(caseData), dates: B.dates(caseData), warnings: B.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
