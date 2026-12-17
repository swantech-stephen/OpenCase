// Agent tool for breaking a lease early, the same as Breaking a lease early in the menu (#961)
(function () {
  AgentTools.register({
    name: "lease_break",
    description: "Break a lease early or move out before the lease ends: the notice the lease needs, the early termination fee, protected reasons (military orders under the SCRA, domestic violence, health, a unit that isn't livable), and the landlord's duty to re-rent instead of charging all the rent left. " +
      "Works out notice and SCRA dates and the rent at stake, and drafts the notice to end the lease, a move-out inspection request, and a letter asking how the unit is being re-rented. (Getting the deposit back: use security_deposit.)",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ landlord, address, state, leaseEnd, rent (dollars), rentDueDay, deposit (dollars), earlyClause, earlyFee (dollars), noticeDays, reason: military|dv|health|unlivable|job|other, moveOutOn, noticeSentOn, rerentAskedOn, rerentedOn, newRent (dollars), landlordClaim (dollars), notes }" },
      draft: { type: "string", enum: ["notice", "inspection", "rerent"] } } },
    edits: true,
    guide: "lease_break works out the notice, SCRA and re-renting math for leaving a lease early and drafts the notice and letters.",
    run: async (args, ctx) => {
      const L = LeaseBreak, steps = [];
      if (args.set || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = L.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the lease"); saveCaseState(); }
      let drafted = null;
      if (args.draft) { const r = draftLeaseBreakDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: L.read(caseData), analysis: L.analysis(caseData), warnings: L.warnings(caseData), drafted, note: "Money is in cents. Proof files are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
