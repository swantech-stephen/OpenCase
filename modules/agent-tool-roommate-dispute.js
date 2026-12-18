// Agent tool for roommate disputes, the same as Roommate dispute in the menu (#1010)
(function () {
  AgentTools.register({
    name: "roommate_dispute",
    description: "Roommate or co-tenant dispute over splitting rent, utilities, a deposit refund or damage: who paid what, each roommate's share, payments between roommates (Venmo, Zelle, cash), and what each owes. " +
      "Drafts a demand for the balance, a roommate agreement or a notice to the landlord that a roommate is leaving. Use \"me\" for the user.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ myName, address, landlord, deposit, depositBack (dollars), depositTo: me|P1, demandOn, replyDays }" },
      add_person: { type: "object", description: "{ name, share (percent), onLease: true|false, inOn, outOn }" },
      update_person: { type: "object", description: "{ id: P1, ...any add_person field }" },
      add_cost: { type: "object", description: "{ month: YYYY-MM, kind: rent|utility|internet|damage|other, what, amount (dollars), paidBy: me|P1, chargeTo: empty to split by shares, or me|P1 }" },
      add_payment: { type: "object", description: "{ date, from: me|P1, to: me|P1, amount (dollars), note }" },
      draft: { type: "string", enum: ["demand", "agreement", "landlord"] },
      to: { type: "string", description: "For draft demand or landlord: the roommate id, like P1" } } },
    edits: true,
    guide: "roommate_dispute tracks shared costs and payments between roommates, works out who owes what, and drafts a demand, agreement or landlord notice.",
    run: async (args, ctx) => {
      const R = RoommateDispute, steps = [];
      if (args.set || args.add_person || args.update_person || args.add_cost || args.add_payment || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = R.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the place"); }
      if (args.add_person) { const r = R.addPerson(caseData, args.add_person); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_person) { const { id, ...f } = args.update_person; const r = R.updatePerson(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (args.add_cost) { const r = R.addCost(caseData, args.add_cost); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.add_payment) { const r = R.addPayment(caseData, args.add_payment); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftRoommateDisputeDoc(args.draft, { to: args.to, person: args.to }); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: R.read(caseData), analysis: R.analysis(caseData), warnings: R.warnings(caseData), drafted, note: "Money is in cents; a negative net means that person owes. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
