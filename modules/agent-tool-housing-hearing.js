// Agent tool for a housing voucher or public housing termination hearing, the same as the menu panel (#1038)
(function () {
  AgentTools.register({
    name: "housing_hearing",
    description: "The housing authority is terminating my Section 8 voucher or public housing: a termination notice, asking for an informal hearing, reviewing my file, VAWA protections or a reasonable accommodation. " +
      "Records the notice, hearing dates and points for the hearing and drafts a hearing request, a request to review the file or a hearing statement.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ authority, program: voucher|public|project, noticeOn, reasons, ruleCited, requestDays, requestedOn, hearingOn, fileReviewedOn, vawa, disability, accommodationAsked, outcome: pending|upheld|reversed|settled }" },
      add_point: { type: "object", description: "{ kind: mitigation|theirs|ours, note }" },
      remove_point: { type: "string", description: "A point id like P1" },
      draft: { type: "string", enum: ["request", "file", "statement"] } } },
    edits: true,
    guide: "housing_hearing tracks a voucher or public housing termination and drafts a hearing request, a file review request or a hearing statement.",
    run: async (args, ctx) => {
      const H = HousingHearing, steps = [];
      if (["set", "add_point", "remove_point", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = H.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the hearing"); }
      if (args.add_point) { const r = H.addPoint(caseData, args.add_point); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.remove_point) { const r = H.removePoint(caseData, args.remove_point); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove_point}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftHousingHearingDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: H.read(caseData), analysis: H.analysis(caseData), warnings: H.warnings(caseData), drafted, note: "Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
