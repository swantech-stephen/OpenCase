// Agent tool for car title or registration problems, the same as Car title or registration in the menu (#1036)
(function () {
  AgentTools.register({
    name: "car_title",
    description: "A car title or registration problem: the dealer or seller never gave me the title, the temporary tag is expiring, the lender won't release the lien after payoff, or the title is branded salvage, flood or rebuilt and nobody told me. " +
      "Records the vehicle, sale, title and contacts and drafts a demand to deliver the title, a demand to release the lien or a complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ vin, year, make, model, seller, sellerKind: dealer|private, boughtOn, price (dollars), tagExpires, status: waiting|received|lien|wrong, brand: none|salvage|rebuilt|flood|lemon|other, disclosed, lender, paidOffOn, releaseDays }" },
      add_contact: { type: "object", description: "{ date, who: seller|lender|agency|other, note }" },
      remove_contact: { type: "string", description: "A contact id like C1" },
      draft: { type: "string", enum: ["title", "release", "complaint"] } } },
    edits: true,
    guide: "car_title tracks a car's title, temporary tag and lien and drafts a demand for the title, a lien release demand or a complaint.",
    run: async (args, ctx) => {
      const C = CarTitle, steps = [];
      if (["set", "add_contact", "remove_contact", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = C.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the vehicle"); }
      if (args.add_contact) { const r = C.addContact(caseData, args.add_contact); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.remove_contact) { const r = C.removeContact(caseData, args.remove_contact); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove_contact}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftCarTitleDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: C.read(caseData), analysis: C.analysis(caseData), warnings: C.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
