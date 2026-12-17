// Agent tool for a life insurance claim, the same as Life insurance claim in the menu (#962)
(function () {
  AgentTools.register({
    name: "life_insurance",
    description: "A life insurance claim as the beneficiary after someone dies: the policy, a delayed or denied claim (contestability within two years, lapse for unpaid premiums, an exclusion, a beneficiary dispute or interpleader), coverage through work under ERISA and its appeal. " +
      "Works out the appeal date and contestable period, and drafts a request for the claim file and policy, an appeal of the denial, and a state insurance department complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ insurer, policyNo, insured, claimant, issuedOn, deathOn, faceAmount (dollars), state, throughWork (boolean), claimFiledOn, status: pending|paid|denied|delayed|interpleader, reason: contestable|lapse|exclusion|beneficiary|documents|other, decisionOn, appealBy, fileRequestedOn, appealedOn, paidOn, paidAmount (dollars), otherClaimants, notes }" },
      draft: { type: "string", enum: ["file", "appeal", "complaint"] } } },
    edits: true,
    guide: "life_insurance tracks a beneficiary's life insurance claim, its denial and appeal date, and drafts the file request, appeal and complaint.",
    run: async (args, ctx) => {
      const L = LifeInsurance, steps = [];
      if (args.set || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = L.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the life insurance claim"); saveCaseState(); }
      let drafted = null;
      if (args.draft) { const r = draftLifeInsuranceDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: L.read(caseData), analysis: L.analysis(caseData), warnings: L.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
