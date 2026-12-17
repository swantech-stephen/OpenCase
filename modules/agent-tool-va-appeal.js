// Agent tool for a VA benefits decision review (#879), the same as VA benefits decision review in the menu
(function () {
  AgentTools.register({
    name: "va_appeal",
    description: "VA benefits decision review for a veteran or survivor (Veterans Affairs disability compensation, service connection, rating too low, pension, survivor benefits): " +
      "choose a review lane (Supplemental Claim, Higher-Level Review, Board of Veterans' Appeals), keep the one-year date that protects the effective date and back pay, track each issue and its evidence (nexus letter, buddy statements), " +
      "and draft a statement in support of claim, a claims file (C-file) request and a cover letter for new evidence.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ veteran, fileNumber, decisionOn, decisionBy: rating|supplemental|hlr|board, contested (true/false), lane: supplemental|hlr|board-direct|board-evidence|board-hearing, filedOn, notes }" },
      add: { type: "array", description: "Issues to add", items: { type: "object", properties: { issue: { type: "string" }, result: { type: "string", enum: ["denied", "low", "granted"] }, rating: { type: "string" }, wanted: { type: "string" } } } },
      update: { type: "object", description: "{ id, result, rating, wanted, addEvidence, removeEvidence }" },
      remove: { type: "string", description: "Issue id to remove" },
      draft: { type: "string", enum: ["statement", "cfile", "cover"], description: "Draft the statement in support of claim, the claims file request or the evidence cover letter" } } },
    edits: true,
    guide: "va_appeal handles a VA (Veterans Affairs) benefits decision review. Social Security disability is disability_appeal; active duty legal protections are scra.",
    run: async (args, ctx) => {
      const V = VaAppeal, steps = [];
      if (args.set || args.add || args.update || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = V.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the VA decision record"); }
      for (const x of Array.isArray(args.add) ? args.add : []) { const r = V.addIssue(caseData, { ...x, rating: x && x.rating != null ? String(x.rating) : "", wanted: x && x.wanted != null ? String(x.wanted) : "" }); if (r.error) return ctx.fail(r.error); }
      if (Array.isArray(args.add) && args.add.length) steps.push(`Added ${args.add.length} issue${args.add.length === 1 ? "" : "s"}`);
      if (args.update) { const { id, ...f } = args.update; const r = V.updateIssue(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push("Updated an issue"); }
      if (args.remove) { const r = V.removeIssue(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed an issue"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftVaAppealDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: V.read(caseData), lanesOpen: V.lanesOpen(caseData), dates: V.dates(caseData), warnings: V.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
