// Agent tool for finding and claiming unclaimed property, the same as Unclaimed property in the menu (#936)
(function () {
  AgentTools.register({
    name: "unclaimed_property",
    description: "Find and claim unclaimed property or unclaimed money held by the state: old bank accounts, deposits, refunds, paychecks, insurance, savings bonds, pensions, or a dead relative's money. " +
      "Lists the states to search and federal sources (MissingMoney, Treasury Hunt, IRS, PBGC, HUD, life insurance locator), tracks each claim and its documents, warns about finder fees and scams, and drafts a claim cover letter and a status request.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ owner (name to search), deceased (true/false), finderFee (percent), notes }" },
      states: { type: "array", items: { type: "object" }, description: "[{ state, searchedOn, found (true/false) }] adds or updates states to search" },
      federal: { type: "object", description: "{ missingmoney|treasury|irs|pbgc|hud|life: YYYY-MM-DD checked, or \"\" }" },
      add_claims: { type: "array", items: { type: "object" }, description: "[{ state, holder, amount (dollars), claimNo, docs, filedOn, paidOn, paid (dollars) }]" },
      update_claim: { type: "object", description: "{ id, ...fields to change }" },
      remove_claim: { type: "string" },
      draft: { type: "string", enum: ["cover", "follow"] },
      claim_id: { type: "string", description: "Which claim to draft for (the first if left out)" } } },
    edits: true,
    guide: "unclaimed_property tracks searches for unclaimed money by state and federal source, the claims, and drafts the claim letters.",
    run: async (args, ctx) => {
      const U = UnclaimedProperty, steps = [];
      if (args.set || args.states || args.federal || args.add_claims || args.update_claim || args.remove_claim || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = U.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the search"); }
      for (const s of Array.isArray(args.states) ? args.states : []) { const r = U.setSearch(caseData, s || {}); if (r.error) return ctx.fail(r.error); }
      if (args.states?.length) steps.push(`Updated ${args.states.length} state${args.states.length === 1 ? "" : "s"}`);
      for (const [k, v] of Object.entries(args.federal && typeof args.federal === "object" ? args.federal : {})) { const r = U.setFederal(caseData, k, v); if (r.error) return ctx.fail(r.error); }
      for (const c of Array.isArray(args.add_claims) ? args.add_claims : []) { const r = U.addClaim(caseData, c || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_claims?.length) steps.push(`Added ${args.add_claims.length} claim${args.add_claims.length === 1 ? "" : "s"}`);
      if (args.update_claim) { const { id, ...f } = args.update_claim; const r = U.updateClaim(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push("Updated a claim"); }
      if (args.remove_claim) { const r = U.removeClaim(caseData, args.remove_claim); if (r.error) return ctx.fail(r.error); steps.push("Removed a claim"); }
      if (steps.length || args.federal) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftUnclaimedPropertyDoc(args.draft, args.claim_id || ""); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const t = U.read(caseData);
      return { result: { record: t, claims: t.claims.map(c => ({ ...c, status: U.claimStatus(c) })), totals: U.totals(caseData), warnings: U.warnings(caseData), drafted, note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
