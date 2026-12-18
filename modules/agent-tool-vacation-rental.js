// Agent tool for a vacation rental or hotel problem, the same as Vacation rental or hotel problem in the menu (#979)
(function () {
  AgentTools.register({
    name: "vacation_rental",
    description: "An Airbnb, Vrbo, Booking.com, vacation rental or hotel stay that was cancelled by the host, not as the listing described, unsafe, dirty, or we couldn't get in. " +
      "Records the booking, problems and when they were reported (platforms have short reporting windows), money paid and extra lodging costs, and drafts a platform refund claim and a demand to the host or hotel.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ place, host, platform: airbnb|vrbo|booking|expedia|hotel|direct|other, listingUrl, bookedOn, checkIn, checkOut, problem: cancelled|notListed|unsafe|dirty|locked|other, hostToldOn, platformToldOn, windowHours, total (dollars), method: card|debit|other, extraCosts (dollars), refund (dollars), demandSentOn, responseDays, answer }" },
      add_problem: { type: "object", description: "{ on, what }" },
      draft: { type: "string", enum: ["claim", "demand"] } } },
    edits: true,
    guide: "vacation_rental tracks a vacation rental or hotel stay gone wrong and drafts the platform claim and a demand.",
    run: async (args, ctx) => {
      const V = VacationRental, steps = [];
      if (args.set || args.add_problem || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = V.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the stay"); }
      if (args.add_problem) { const r = V.addProblem(caseData, args.add_problem); if (r.error) return ctx.fail(r.error); steps.push(`Added problem ${r.item.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftVacationRentalDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: V.read(caseData), analysis: V.analysis(caseData), warnings: V.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
