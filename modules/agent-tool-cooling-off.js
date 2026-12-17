// Agent tool for cancelling a purchase or loan in the cooling-off period, the same as Cancel in the cooling-off
// period in the menu (#929)
(function () {
  AgentTools.register({
    name: "cooling_off",
    description: "Cancel a purchase, contract or loan in the cooling-off period: can I still cancel what a salesman sold me at my house? The 3-day right to cancel a door-to-door sale or a sale away from the seller's store (FTC rule), " +
      "rescind a refinance or home equity loan (Truth in Lending), a timeshare, or another contract with a cancellation period. " +
      "Works out the last day to cancel (business days skip Sundays and federal holidays), the refund deadline, and drafts the cancellation notice and a refund demand.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ kind: door|loan|timeshare|other|car, seller, item, price (dollars), state, signedOn, noticeOn (date the cancellation form or disclosures came, if later), gotForm (true/false), days, dayType: business|calendar, cancelSentOn, method: mail|email|hand|other, proof, refundOn, notes }" },
      draft: { type: "string", enum: ["notice", "refund"] } } },
    edits: true,
    guide: "cooling_off works out the deadline to cancel in a cooling-off period (door-to-door, home loans, timeshares) and drafts the notice and refund demand.",
    run: async (args, ctx) => {
      const C = CoolingOff, steps = [];
      if (args.set || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = C.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the contract"); saveCaseState(); }
      let drafted = null;
      if (args.draft) { const r = draftCoolingOffDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: C.read(caseData), rule: C.rule(caseData), dates: C.dates(caseData), warnings: C.warnings(caseData), drafted, note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
