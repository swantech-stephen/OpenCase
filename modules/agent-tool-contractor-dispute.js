// Agent tool for a contractor dispute (#798), the same as Contractor dispute in the menu
(function () {
  AgentTools.register({
    name: "contractor_dispute",
    description: "Contractor or home repair dispute: a contractor, roofer or remodeler who took a deposit and didn't finish, or did bad workmanship. Tracks the contract, change orders, payments, percent done, defects with repair estimates and photos, lien waivers from suppliers, works out the amount to claim, sends it to damages and drafts a demand letter.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "Job details: { contractor, license, contact, address, scope, contractOn, price, startOn, finishBy, stoppedOn, percentDone, completeCost, estimator, demandSentOn, demandDays }" },
      payment: { type: "object", description: "Add a payment: { on, amount, method: check|card|transfer|app|cash|financing, note }" },
      changeOrder: { type: "object", description: "Add a change order: { on, what, amount, signed }" },
      defect: { type: "object", description: "Add a defect: { where, what, estimate, exhibitIds }" },
      lienParty: { type: "object", description: "Add a supplier or subcontractor: { name, role, waiverOn }" },
      damages: { type: "boolean", description: "Send the claim to Damages" },
      draft: { type: "boolean", description: "Draft the demand letter" } } },
    edits: true,
    guide: "contractor_dispute tracks a contractor job gone wrong, works out the claim and drafts a demand letter.",
    run: async (args, ctx) => {
      const C = ContractorDispute, editing = args.set || args.payment || args.changeOrder || args.defect || args.lienParty || args.damages || args.draft;
      if (editing) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const steps = [];
      const step = (r, text) => { if (r && r.error) throw new Error(r.error); steps.push(text); };
      try {
        if (args.set) step(C.set(caseData, args.set), "Updated the job");
        if (args.payment) step(C.addPayment(caseData, args.payment), "Added a payment");
        if (args.changeOrder) step(C.addChangeOrder(caseData, args.changeOrder), "Added a change order");
        if (args.defect) step(C.addDefect(caseData, args.defect), "Added a defect");
        if (args.lienParty) step(C.addLienParty(caseData, args.lienParty), "Added a supplier");
      } catch (err) { return ctx.fail(err.message); }
      if (args.damages) steps.push(`Damages: ${C.money(syncContractorDamages())}`);
      if (editing) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftContractorDemand(); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { job: C.read(caseData), totals: C.totals(caseData), warnings: C.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
