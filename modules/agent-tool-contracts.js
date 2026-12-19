// Agent tool for contracts and what each side promised, the same as Records → Contracts (#1091)
(function () {
  AgentTools.register({
    name: "contracts",
    description: "Contracts and agreements with customers, vendors, landlords or partners: what each side promised and by when (deliver, pay net 30), what's done or late, money past due to us, " +
      "promises found in the signed copy, and drafts a friendly reminder or a notice of breach.",
    parameters: { type: "object", properties: {
      add: { type: "object", description: "{ title, party, side: customer|vendor|landlord|partner|employee|other, signedOn, endsOn, cureDays }" },
      update: { type: "object", description: "{ id: K1, ...same fields, noticeOn, changes }" },
      add_obligation: { type: "object", description: "{ contract: K1, who: us|them, what, due, amount (dollars) }" },
      mark_done: { type: "object", description: "{ id: O1, done: true, doneOn }" },
      find: { type: "string", description: "Contract id: list promise-like sentences in its signed copy (suggestions; add them with add_obligation)" },
      draft: { type: "object", description: "{ id: K1, which: reminder|breach }" } } },
    edits: true,
    guide: "contracts tracks what each side of an agreement promised and by when, finds promises in the signed copy and drafts a reminder or notice of breach.",
    run: async (args, ctx) => {
      const K = Contracts, steps = [];
      if (args.add || args.update || args.add_obligation || args.mark_done || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      let added = null;
      if (args.add) { const r = K.add(caseData, args.add); if (r.error) return ctx.fail(r.error); added = r.contract.id; steps.push(`Added ${added}`); }
      if (args.update) { const { id, ...f } = args.update; const r = K.update(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${id}`); }
      if (args.add_obligation) { const { contract, ...f } = args.add_obligation; const r = K.addObligation(caseData, contract || added, f); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.obligation.id}`); }
      if (args.mark_done) { const { id, ...f } = args.mark_done; const r = K.updateObligation(caseData, id, { done: true, ...f }); if (r.error) return ctx.fail(r.error); steps.push(`Marked ${id}`); }
      if (steps.length) saveCaseState();
      let found = null;
      if (args.find) { const r = findContractObligations(args.find); if (r.error) return ctx.fail(r.error); found = r.found; }
      let drafted = null;
      if (args.draft) { const r = draftContractDoc(args.draft.id, args.draft.which); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { contracts: K.read(caseData), analysis: K.analysis(caseData), warnings: K.warnings(caseData), added, found, drafted, note: "Amounts are in cents. Ask the user before adding found promises." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
