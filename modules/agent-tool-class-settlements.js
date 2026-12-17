// Agent tool for class action settlements (#901), the same as Class action settlements in the menu
(function () {
  AgentTools.register({
    name: "class_settlements",
    description: "Class action settlement notice: I got a notice or email about a class action settlement (a data breach, a product, bank fees) and need to decide whether to file a claim, opt out, object or do nothing. " +
      "Records each settlement (case name, court, case number, website, claim ID, what it covers), the claim, opt-out and objection deadlines and the final approval hearing, explains each choice, and drafts an opt-out (request for exclusion) or an objection.",
    parameters: { type: "object", properties: {
      add: { type: "array", items: { type: "object" }, description: "[{ name, court, caseNumber, website, claimId, covers, choice: claim|optout|object|none, claimBy, optOutBy, objectBy, hearingOn (YYYY-MM-DD), proof, notes }]" },
      edit: { type: "object", description: "{ id, ...fields to change (doneOn: YYYY-MM-DD when the choice was carried out) }" },
      remove: { type: "string", description: "Settlement id to remove" },
      draft: { type: "object", description: "{ id, which: optout|objection, reasons, speak (true to say you'll appear at the hearing) }" } } },
    edits: true,
    guide: "class_settlements tracks class action settlement notices, their claim, opt-out and objection deadlines, and drafts an opt-out or objection.",
    run: async (args, ctx) => {
      const C = ClassSettlements, steps = [];
      if (args.add || args.edit || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      for (const x of Array.isArray(args.add) ? args.add : []) { const r = C.add(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add?.length) steps.push(`Added ${args.add.length} settlement${args.add.length === 1 ? "" : "s"}`);
      if (args.edit) { const { id, ...f } = args.edit; const r = C.edit(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.settlement.name}`); }
      if (args.remove) { const r = C.remove(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed a settlement"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftClassSettlementDoc(args.draft.id, args.draft.which, args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const items = C.list(caseData).map(x => ({ ...x, status: C.status(x).text, warnings: C.warnings(x) }));
      return { result: { settlements: items, choices: C.CHOICE, drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
