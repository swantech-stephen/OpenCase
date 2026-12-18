// Agent tool for toll bills, the same as Toll bills in the menu (#1008)
(function () {
  AgentTools.register({
    name: "toll_bills",
    description: "Toll violation notices and fees: tolls billed after the car was sold, returned or stolen, tolls the transponder (E-ZPass, SunPass, FasTrak and others) already paid, stacked late fees, rental company toll charges. " +
      "Records each notice, shows why it can be disputed, and drafts a dispute, a request to pay the toll and waive fees, or a rental company dispute.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ plate, state, transponder, rental, goneWhy: sold|returned|stolen|plates|other, goneOn, movedOn }" },
      add_notice: { type: "object", description: "{ agency, number, travelOn, plaza, toll (dollars), fees (dollars), dueOn, tag: yes|no|unsure (transponder paid it) }" },
      update_notice: { type: "object", description: "{ id: N1, status: open|disputed|paid|dismissed, tag, ...any add_notice field }" },
      draft: { type: "string", enum: ["dispute", "waive", "rental"] } } },
    edits: true,
    guide: "toll_bills records toll violation notices, flags ones after the car was sold or already paid by transponder, and drafts disputes.",
    run: async (args, ctx) => {
      const T = TollBills, steps = [];
      if (args.set || args.add_notice || args.update_notice || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = T.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the car"); }
      if (args.add_notice) { const r = T.addNotice(caseData, args.add_notice); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_notice) { const { id, ...f } = args.update_notice; const r = T.updateNotice(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftTollBillsDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: T.read(caseData), analysis: T.analysis(caseData), warnings: T.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
