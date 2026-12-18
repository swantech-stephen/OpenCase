// Agent tool for a rent increase notice, the same as Rent increase notice in the menu (#998)
(function () {
  AgentTools.register({
    name: "rent_increase",
    description: "A landlord raised the rent or sent a rent increase notice: check the notice period, a mid-lease increase, rent control or a cap, and retaliation after repair requests. " +
      "Records the notice, old and new rent, lease and requests, and drafts a letter to the landlord, a rent board complaint or a payment under protest.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ landlord, address, state, noticeOn, delivered: hand|mail|posted|email|portal|other, oldRent, newRent (monthly dollars), effectiveOn, noticeDays, leaseKind: fixed|monthly|unsure, leaseEnds, capped: no|yes|unsure, capPct }" },
      add_complaint: { type: "object", description: "{ date, what }: a repair request or complaint made before the notice" },
      draft: { type: "string", enum: ["correct", "board", "protest"] } } },
    edits: true,
    guide: "rent_increase checks a rent increase notice and drafts a letter, a rent board complaint or a payment under protest.",
    run: async (args, ctx) => {
      const R = RentIncrease, steps = [];
      if (args.set || args.add_complaint || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = R.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the rent increase"); }
      if (args.add_complaint) { const r = R.addComplaint(caseData, args.add_complaint); if (r.error) return ctx.fail(r.error); steps.push(`Added request ${r.item.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftRentIncreaseDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: R.read(caseData), analysis: R.analysis(caseData), warnings: R.warnings(caseData), drafted, note: "Money is in cents. The notice period and caps come from state and local law the user enters. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
