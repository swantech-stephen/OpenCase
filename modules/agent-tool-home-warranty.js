// Agent tool for a denied home warranty claim, the same as Home warranty claim denied in the menu (#991)
(function () {
  AgentTools.register({
    name: "home_warranty",
    description: "A home warranty (home service contract) company denied, delayed or underpaid a claim for an appliance or system (AC, furnace, water heater, plumbing), for example as pre-existing or lack of maintenance, or offered a low cash-out. " +
      "Records the contract, each claim with its decision, fees and costs, the appeal, and drafts an appeal, a reimbursement demand and a regulator complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ company, contractNo, startedOn, endsOn, premium (dollars), fee (service fee dollars), regulator, appealSentOn, responseDays, answerOn, answer }" },
      add_claim: { type: "object", description: "{ item, filedOn, status: open|denied|partial|cashout|paid, reason: preexisting|maintenance|code|notCovered|limit|other, fee, cost, paid (dollars), note }" },
      update_claim: { type: "object", description: "{ id: C1, ...fields as add_claim }" },
      draft: { type: "string", enum: ["appeal", "reimburse", "complaint"] } } },
    edits: true,
    guide: "home_warranty tracks home warranty claims and drafts the appeal, reimbursement demand and regulator complaint.",
    run: async (args, ctx) => {
      const H = HomeWarranty, steps = [];
      if (args.set || args.add_claim || args.update_claim || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = H.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the contract"); }
      if (args.add_claim) { const r = H.addClaim(caseData, args.add_claim); if (r.error) return ctx.fail(r.error); steps.push(`Added claim ${r.item.id}`); }
      if (args.update_claim) { const { id, ...f } = args.update_claim; const r = H.updateClaim(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated claim ${id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftHomeWarrantyDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: H.read(caseData), analysis: H.analysis(caseData), warnings: H.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
