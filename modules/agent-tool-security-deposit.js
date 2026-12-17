// Agent tool for a withheld security deposit (#784), the same as Security deposit in the menu
(function () {
  AgentTools.register({
    name: "security_deposit",
    description: "Landlord kept my security deposit or charged deductions after I moved out: the state's deadline to return it, which charges are normal wear and tear, what I can ask for, add it to damages and draft a demand letter or small claims statement.",
    parameters: { type: "object", properties: {
      landlord: { type: "string" }, state: { type: "string", description: "Two-letter state" }, amount: { type: "string", description: "Deposit paid" }, returned: { type: "string" },
      movedOutOn: { type: "string" }, forwardingSentOn: { type: "string" }, listReceivedOn: { type: "string" }, demandSentOn: { type: "string" },
      deductions: { type: "array", items: { type: "object", properties: { what: { type: "string" }, amount: { type: "string" }, kind: { type: "string", enum: Object.keys(SecurityDeposit.KINDS) }, disputed: { type: "boolean" }, cite: { type: "string" } } } },
      addToDamages: { type: "boolean" }, draft: { type: "string", enum: ["demand", "claim"] } } },
    edits: true,
    rules: ["GA", "FL", "AL", "SC", "CA", "NC", "VA", "TX"],
    guide: "security_deposit tracks a withheld deposit, the landlord's deadline and disputed deductions, and drafts the demand letter.",
    run: async (args, ctx) => {
      const fields = ["landlord", "state", "amount", "returned", "movedOutOn", "forwardingSentOn", "listReceivedOn", "demandSentOn"].filter(k => args[k] !== undefined);
      const deds = Array.isArray(args.deductions) ? args.deductions : [];
      if (fields.length || deds.length || args.addToDamages || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (fields.length) { const r = SecurityDeposit.set(caseData, Object.fromEntries(fields.map(k => [k, args[k]]))); if (r.error) return ctx.fail(r.error); }
      const errors = [];
      deds.forEach(x => { const r = SecurityDeposit.addDeduction(caseData, x); if (r.error) errors.push(`${x.what || "?"}: ${r.error}`); });
      if (args.addToDamages) syncDepositDamages();
      if (fields.length || deds.length || args.addToDamages) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftSecurityDeposit(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; }
      const t = SecurityDeposit.totals(caseData);
      return { result: { deposit: SecurityDeposit.read(caseData), deadline: SecurityDeposit.deadline(caseData), totals: { ...t, claimText: SecurityDeposit.money(t.claim) }, warnings: SecurityDeposit.warnings(caseData), errors, drafted },
        step: drafted ? { text: `Drafted "${drafted}"` } : fields.length || deds.length ? { text: "Updated the security deposit" } : undefined };
    }
  });
})();
