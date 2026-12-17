// Agent tool for fair housing (#844), the same as Fair housing in the menu
(function () {
  AgentTools.register({
    name: "fair_housing",
    description: "Fair housing and housing discrimination: a landlord, seller, lender or insurer treated me differently because of race, color, religion, sex, national origin, disability or having kids; refused to rent; denied a reasonable accommodation (emotional support or assistance animal, parking space, transfer) or modification (ramp, grab bars); retaliated after I complained. Records the basis, a dated timeline and witnesses, accommodation requests and answers; counts the HUD complaint window (1 year) and lawsuit window (2 years); drafts an accommodation request, a follow-up, a HUD complaint outline and a retaliation timeline.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ provider, address, kind: rent|buy|loan|insurance|other, bases: [race|color|religion|sex|national-origin|disability|familial-status], otherBasis, summary, lastActOn, hudOn, stateAgencyOn, retaliationOn, retaliationNote }" },
      add_events: { type: "array", items: { type: "object" }, description: "[{ date, note, witness }]" },
      add_requests: { type: "array", items: { type: "object" }, description: "[{ what, need, type: accommodation|modification, askedOn, answer: pending|granted|denied|partial, answeredOn }]" },
      draft: { type: "string", enum: ["request", "followup", "hud", "retaliation"], description: "Draft the latest accommodation request, a follow-up, the HUD complaint outline or the retaliation timeline" } } },
    edits: true,
    guide: "fair_housing handles housing discrimination, accommodation requests and HUD windows.",
    run: async (args, ctx) => {
      const F = FairHousing, steps = [];
      if (args.set || args.add_events || args.add_requests || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = F.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the fair housing record"); }
      for (const ev of args.add_events || []) { const r = F.addEvent(caseData, ev); if (r.error) return ctx.fail(r.error); }
      if (args.add_events?.length) steps.push(`Added ${args.add_events.length} event${args.add_events.length === 1 ? "" : "s"}`);
      for (const a of args.add_requests || []) { const r = F.addAccommodation(caseData, a); if (r.error) return ctx.fail(r.error); }
      if (args.add_requests?.length) steps.push(`Added ${args.add_requests.length} request${args.add_requests.length === 1 ? "" : "s"}`);
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftFairHousingDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: F.read(caseData), dates: F.dates(caseData), warnings: F.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
