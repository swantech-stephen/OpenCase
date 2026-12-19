// Agent tool for insurance policies on file, the same as Records → Insurance policies (#1110)
(function () {
  AgentTools.register({
    name: "insurance_policies",
    description: "The user's insurance policies on file (home, renters, auto, health, life, farm, crop, business, umbrella): company, policy number, agent, premium, renewal date, deductible, " +
      "limits from the declarations page, and claims under each. Look up which policy covers something, record a renewal or a claim, or print a summary of all policies.",
    parameters: { type: "object", properties: {
      find: { type: "object", description: "{ kind, text } to look up policies (e.g. text: the address or vehicle)" },
      add: { type: "object", description: "{ kind, carrier, number, agent, agentContact, covers, limits, premium (dollars), every (months), renewsOn, deductible (dollars) }" },
      update: { type: "object", description: "{ id: IP1, ...same fields, cancelledOn }" },
      renewed: { type: "object", description: "{ id: IP1, premium } moves the renewal date one term forward" },
      add_claim: { type: "object", description: "{ policy: IP1, on, what, number, status: open|paid|denied|closed, amount }" },
      update_claim: { type: "object", description: "{ id: IC1, status, number, amount }" },
      draft: { type: "boolean", description: "Put a one-page summary of all policies in a draft" } } },
    edits: true,
    guide: "insurance_policies lists the user's policies with declarations, renewals and claims, finds the one that covers something, and prints a summary.",
    run: async (args, ctx) => {
      const I = InsurancePolicies, steps = [];
      if (["add", "update", "renewed", "add_claim", "update_claim", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const ok = (r, s) => { if (r.error) throw new Error(r.error); steps.push(s(r)); return r; };
      let added = null;
      try {
        if (args.add) added = ok(I.add(caseData, args.add), r => `Added policy ${r.policy.id}`).policy.id;
        if (args.update) { const { id, ...f } = args.update; ok(I.update(caseData, id, f), () => `Updated ${id}`); }
        if (args.renewed) ok(I.renewed(caseData, args.renewed.id, args.renewed), r => `Next renewal ${r.policy.renewsOn}`);
        if (args.add_claim) { const { policy, ...f } = args.add_claim; ok(I.addClaim(caseData, policy || added, f), r => `Added claim ${r.claim.id}`); }
        if (args.update_claim) { const { id, ...f } = args.update_claim; ok(I.updateClaim(caseData, id, f), () => `Updated ${id}`); }
      } catch (err) { if (steps.length) saveCaseState(); return ctx.fail(err.message); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { drafted = draftInsuranceSummary().title; steps.push(`Drafted "${drafted}"`); }
      const policies = args.find ? I.find(caseData, args.find) : I.list(caseData);
      return { result: { policies, totals: I.totals(caseData), warnings: I.warnings(caseData), added, drafted, note: "Money is in cents. Quote the limits as entered; don't say whether something is covered — that's up to the policy and the company." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
