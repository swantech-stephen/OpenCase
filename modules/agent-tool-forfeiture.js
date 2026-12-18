// Agent tool for property seized by police (civil forfeiture), the same as Property seized by police in the menu (#989)
(function () {
  AgentTools.register({
    name: "forfeiture",
    description: "Police or a federal agency seized cash, a car, a phone or other property (civil asset forfeiture), with or without criminal charges. " +
      "Records the seizure, each item and its value and owner, the notice and the deadline to file a claim, the criminal case's status and proof of ownership and lawful source, and drafts a claim, a request for return and a hardship release request.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ agency, caseNo, seizedOn, place, noticeHow: mail|hand|published|none, noticeOn, claimDays (from the notice), claimFiledOn, hearingOn, federal: yes|no|unsure, charged: none|pending|dismissed|convicted, source, innocent, hardship }" },
      add_item: { type: "object", description: "{ what, kind: cash|vehicle|phone|jewelry|home|other, value (dollars), owner: me|shared|other }" },
      update_item: { type: "object", description: "{ id: P1, ...fields as add_item, returnedOn }" },
      draft: { type: "string", enum: ["claim", "return", "hardship"] } } },
    edits: true,
    guide: "forfeiture tracks seized property and the claim deadline, and drafts a claim, a request for return and a hardship release.",
    run: async (args, ctx) => {
      const F = Forfeiture, steps = [];
      if (args.set || args.add_item || args.update_item || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = F.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the seizure"); }
      if (args.add_item) { const r = F.addItem(caseData, args.add_item); if (r.error) return ctx.fail(r.error); steps.push(`Added item ${r.item.id}`); }
      if (args.update_item) { const { id, ...f } = args.update_item; const r = F.updateItem(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated item ${id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftForfeitureDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: F.read(caseData), analysis: F.analysis(caseData), warnings: F.warnings(caseData), drafted, note: "Values are in cents. The claim deadline is an estimate unless claimDays is set from the notice. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
