// Agent tool for insurance policies on file, the same as Records → Insurance policies (#1110)
(function () {
  AgentTools.register({
    name: "insurance_policies",
    description: "The user's insurance policies on file (home, renters, auto, health, life, farm, crop, business, umbrella): company, policy number, agent, premium, renewal date, deductible, " +
      "limits from the declarations page, and claims under each. Look up which policy covers something, record a renewal or a claim, or print a summary of all policies. " +
      "Read a declarations page (dec page) into a policy: company, number, named insured, policy period, premium, each coverage with its limit and deductible, and the endorsements; " +
      "and say which policy and coverage a loss (fire, theft, a car accident, a guest who fell) might fall under, quoting the declarations.",
    parameters: { type: "object", properties: {
      find: { type: "object", description: "{ kind, text } to look up policies (e.g. text: the address or vehicle)" },
      add: { type: "object", description: "{ kind, carrier, number, agent, agentContact, covers, limits, premium (dollars), every (months), renewsOn, deductible (dollars) }" },
      update: { type: "object", description: "{ id: IP1, ...same fields, cancelledOn }" },
      renewed: { type: "object", description: "{ id: IP1, premium } moves the renewal date one term forward" },
      add_claim: { type: "object", description: "{ policy: IP1, on, what, number, status: open|paid|denied|closed, amount }" },
      update_claim: { type: "object", description: "{ id: IC1, status, number, amount }" },
      draft: { type: "boolean", description: "Put a one-page summary of all policies in a draft" },
      read_declarations: { type: "object", description: "{ id: IP1, exhibit: \"Exhibit 4\" (optional; the page attached to the policy if left out) } reads the declarations page for the person to check" },
      confirm_declarations: { type: "object", description: "{ id: IP1 } confirms the reading and fills the policy; only after the person checked it" },
      which_policy: { type: "string", description: "What happened (a loss); answers which policy and coverage lines it might fall under, quoting the declarations" } } },
    edits: true,
    guide: "insurance_policies lists the user's policies with declarations, renewals and claims, reads a declarations page into a policy (read_declarations, then confirm_declarations once the person checked it), quotes which policy and coverage a loss might fall under (which_policy; never say whether it's covered), and prints a summary.",
    run: async (args, ctx) => {
      const I = InsurancePolicies, steps = [];
      if (["add", "update", "renewed", "add_claim", "update_claim", "draft", "read_declarations", "confirm_declarations"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const ok = (r, s) => { if (r.error) throw new Error(r.error); steps.push(s(r)); return r; };
      let added = null;
      try {
        if (args.add) added = ok(I.add(caseData, args.add), r => `Added policy ${r.policy.id}`).policy.id;
        if (args.update) { const { id, ...f } = args.update; ok(I.update(caseData, id, f), () => `Updated ${id}`); }
        if (args.renewed) ok(I.renewed(caseData, args.renewed.id, args.renewed), r => `Next renewal ${r.policy.renewsOn}`);
        if (args.add_claim) { const { policy, ...f } = args.add_claim; ok(I.addClaim(caseData, policy || added, f), r => `Added claim ${r.claim.id}`); }
        if (args.update_claim) { const { id, ...f } = args.update_claim; ok(I.updateClaim(caseData, id, f), () => `Updated ${id}`); }
      } catch (err) { if (steps.length) saveCaseState(); return ctx.fail(err.message); }
      let declarations = null;
      if (args.read_declarations) {
        const { id, exhibit } = args.read_declarations;
        const ex = exhibit ? (CaseDocs.exhibits(caseData) || []).find(x => String(x.id).toLowerCase() === String(exhibit).toLowerCase()) : null;
        if (exhibit && !ex) return ctx.fail(`No ${exhibit}.`);
        const r = await readPolicyDeclarations(id || added, ex, { outside: ctx.inPool, replace: true });
        if (r.error) return ctx.fail(r.error);
        declarations = r.dec; steps.push(`Read the declarations page for ${id || added} (${r.dec.coverages.length} coverage lines); the person should check it in Insurance policies`);
      }
      if (args.confirm_declarations) {
        const r = InsuranceDec.confirm(caseData, args.confirm_declarations.id);
        if (r.error) return ctx.fail(r.error);
        declarations = r.dec; steps.push(`Confirmed the declarations for ${args.confirm_declarations.id}${r.filled.length ? `; filled ${r.filled.join(", ")}` : ""}`);
        saveCaseState();
      }
      const which = args.which_policy ? whichPolicyCovers(args.which_policy) : null;
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { drafted = draftInsuranceSummary().title; steps.push(`Drafted "${drafted}"`); }
      const policies = args.find ? I.find(caseData, args.find) : I.list(caseData);
      return { result: { policies, totals: I.totals(caseData), warnings: I.warnings(caseData), added, drafted, ...(declarations ? { declarations } : {}), ...(which ? { which_policy: which } : {}), note: "Money is in cents. Quote the limits as entered; don't say whether something is covered — that's up to the policy and the company." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
