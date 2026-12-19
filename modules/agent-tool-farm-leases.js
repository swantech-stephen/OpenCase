// Agent tool for farmland leases, the same as Records → Farmland leases (#1098)
(function () {
  AgentTools.register({
    name: "farm_leases",
    description: "Farmland or pasture leases (cash rent, crop share, flexible rent), as landlord or tenant: the last day to give notice to end or change the lease before it renews, rent due and paid, duties. " +
      "Drafts a notice to end the lease, a notice to change the rent or terms, and a rent receipt.",
    parameters: { type: "object", properties: {
      add_lease: { type: "object", description: "{ other (landlord or tenant name), role: tenant|landlord, otherContact, kind: cash|share|flex|pasture|other, rent (dollars per acre), share, acres, yearStart (MM-DD), written (true/false), noticeBy (MM-DD) or noticeDays, noticeHow, duties: [], notes }" },
      update_lease: { type: "object", description: "{ id: FL1, ...same fields, noticeGivenOn, fieldIds }" },
      add_rent: { type: "object", description: "{ lease: FL1, dueOn, amount (dollars; blank for a year's rent) }" },
      pay_rent: { type: "object", description: "{ id: R1, paidOn, paid (dollars) }" },
      draft: { type: "object", description: "{ id: FL1, which: end|change|receipt, terms (for change), rent: R1 (for receipt) }" } } },
    edits: true,
    guide: "farm_leases tracks farmland leases: the notice deadline to end or change one, rent, duties; drafts the notice and receipts.",
    run: async (args, ctx) => {
      const L = FarmLeases, steps = [];
      if (["add_lease", "update_lease", "add_rent", "pay_rent", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      let added = null, drafted = null;
      const ok = (r, s) => { if (r.error) throw new Error(r.error); steps.push(s(r)); return r; };
      try {
        if (args.add_lease) added = ok(L.addLease(caseData, args.add_lease), r => `Added lease ${r.lease.id}`).lease.id;
        if (args.update_lease) { const { id, ...f } = args.update_lease; ok(L.updateLease(caseData, id, f), () => `Updated ${id}`); }
        if (args.add_rent) { const { lease, ...f } = args.add_rent; ok(L.addRent(caseData, lease || added, f), r => `Added rent ${r.rent.id}`); }
        if (args.pay_rent) { const { id, ...f } = args.pay_rent; ok(L.payRent(caseData, id, f), () => `Marked ${id} paid`); }
      } catch (err) { if (steps.length) saveCaseState(); return ctx.fail(err.message); }
      if (steps.length) saveCaseState();
      if (args.draft) { const { id, which, ...o } = args.draft; const r = draftFarmLeaseDoc(id || added, which, o); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: L.read(caseData), analysis: L.analysis(caseData), warnings: L.warnings(caseData), added, drafted,
        note: "The notice rule comes from the lease or the user's state; ask for it, never assume it. Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
