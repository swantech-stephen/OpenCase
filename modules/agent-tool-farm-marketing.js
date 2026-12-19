// Agent tool for grain and livestock marketing, the same as Records → Grain and livestock sales (#1099)
(function () {
  AgentTools.register({
    name: "farm_marketing",
    description: "Grain and livestock sales on a farm: cash and forward contracts with an elevator or buyer, loads delivered with scale tickets, settlement sheets with moisture and grade discounts, bins and storage. " +
      "Shows what's left to deliver, what's been paid and what's owed; drafts a letter asking for a short payment and a grading dispute letter.",
    parameters: { type: "object", properties: {
      add_contract: { type: "object", description: "{ buyer, commodity, quantity, unit: bu|cwt|lb|ton|head, price (dollars per unit), basis, kind: cash|forward|basis|hta|delayed|other, number, deliverFrom, deliverTo, notes }" },
      update_contract: { type: "object", description: "{ id: MC1, ...same fields }" },
      add_delivery: { type: "object", description: "{ contract: MC1, on, quantity, ticket, moisture, grade, notes }" },
      add_settlement: { type: "object", description: "{ contract: MC1, on, gross (dollars), discounts (dollars), paidOn, notes }" },
      update_settlement: { type: "object", description: "{ id: MS1, paidOn, gross, discounts, notes }" },
      add_storage: { type: "object", description: "{ where, commodity, quantity, unit, receipt }" },
      draft: { type: "object", description: "{ id: MC1, which: payment|grading, delivery: MD1 (for grading) }" } } },
    edits: true,
    guide: "farm_marketing tracks grain and livestock contracts, loads, settlements and storage; drafts short-payment and grading letters.",
    run: async (args, ctx) => {
      const M = FarmMarketing, steps = [];
      if (["add_contract", "update_contract", "add_delivery", "add_settlement", "update_settlement", "add_storage", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      let added = null, drafted = null;
      const ok = (r, s) => { if (r.error) throw new Error(r.error); steps.push(s(r)); return r; };
      try {
        if (args.add_contract) added = ok(M.addContract(caseData, args.add_contract), r => `Added contract ${r.contract.id}`).contract.id;
        if (args.update_contract) { const { id, ...f } = args.update_contract; ok(M.updateContract(caseData, id, f), () => `Updated ${id}`); }
        if (args.add_delivery) { const { contract, ...f } = args.add_delivery; ok(M.addDelivery(caseData, contract || added, f), r => `Added load ${r.delivery.id}`); }
        if (args.add_settlement) { const { contract, ...f } = args.add_settlement; ok(M.addSettlement(caseData, contract || added, f), r => `Added settlement ${r.settlement.id}`); }
        if (args.update_settlement) { const { id, ...f } = args.update_settlement; ok(M.updateSettlement(caseData, id, f), () => `Updated ${id}`); }
        if (args.add_storage) ok(M.addStorage(caseData, args.add_storage), r => `Added storage ${r.storage.id}`);
      } catch (err) { if (steps.length) saveCaseState(); return ctx.fail(err.message); }
      if (steps.length) saveCaseState();
      if (args.draft) { const { id, which, ...o } = args.draft; const r = draftFarmMarketingDoc(id || added, which, o); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: M.read(caseData), analysis: M.analysis(caseData), warnings: M.warnings(caseData), added, drafted, note: "Prices and terms come from the user's contracts. Don't advise when or how to sell. Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
