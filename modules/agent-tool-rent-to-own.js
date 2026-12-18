// Agent tool for rent-to-own agreements, the same as Rent-to-own agreement in the menu (#1032)
(function () {
  AgentTools.register({
    name: "rent_to_own",
    description: "Rent-to-own or lease-to-own furniture, appliances or electronics: total cost versus the cash price, missing disclosures, late fees, the early purchase option, reinstating after a missed payment, and threats or a store taking items back. " +
      "Records the agreement, payments and contacts and drafts an early purchase request, a fee dispute or an attorney general complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ store, items, startOn, payment (dollars), frequency: weekly|biweekly|monthly, count, cashPrice (dollars), reinstateDays, missedOn, shown: { cash, total, count, epo } (true if the agreement showed it) }" },
      add_payment: { type: "object", description: "{ date, amount (dollars), fee (dollars) }" },
      add_contact: { type: "object", description: "{ date, kind: call|visit|letter|threat|entry, note }" },
      remove: { type: "string", description: "A payment id like P1 or a contact id like C1" },
      draft: { type: "string", enum: ["epo", "fees", "complaint"] } } },
    edits: true,
    guide: "rent_to_own tracks a rent-to-own agreement and drafts an early purchase request, a fee dispute or an attorney general complaint.",
    run: async (args, ctx) => {
      const R = RentToOwn, steps = [];
      if (args.set || args.add_payment || args.add_contact || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = R.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the agreement"); }
      if (args.add_payment) { const r = R.addPayment(caseData, args.add_payment); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.add_contact) { const r = R.addContact(caseData, args.add_contact); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.remove) { const r = R.remove(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftRentToOwnDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: R.read(caseData), analysis: R.analysis(caseData), warnings: R.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
