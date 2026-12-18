// Agent tool for a will or estate dispute as an heir, the same as the menu panel (#1039)
(function () {
  AgentTools.register({
    name: "estate_dispute",
    description: "A will or estate dispute: I was left out of my parent's will, I want to contest the will, the executor won't share the inventory or accounting, or I need the probate deadline to object or file a claim. " +
      "Records the estate, the will, the notice and concerns and drafts a request for the will and records, a demand for an accounting or an objection outline.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ decedent, diedOn, county, court, caseNumber, executor, willDated, share, laterWill, noticeOn, contestDays, inventoryDue, inventoryFiled, accountingDue, accountingFiled }" },
      add_concern: { type: "object", description: "{ kind: influence|capacity|assets|selfDealing|silence|other, note }" },
      remove_concern: { type: "string", description: "A concern id like K1" },
      draft: { type: "string", enum: ["records", "accounting", "objection"] } } },
    edits: true,
    guide: "estate_dispute tracks a probate case from an heir's side and drafts a records request, an accounting demand or an objection outline.",
    run: async (args, ctx) => {
      const E = EstateDispute, steps = [];
      if (["set", "add_concern", "remove_concern", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = E.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the estate"); }
      if (args.add_concern) { const r = E.addConcern(caseData, args.add_concern); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.remove_concern) { const r = E.removeConcern(caseData, args.remove_concern); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove_concern}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftEstateDisputeDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: E.read(caseData), analysis: E.analysis(caseData), warnings: E.warnings(caseData), drafted, note: "Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
