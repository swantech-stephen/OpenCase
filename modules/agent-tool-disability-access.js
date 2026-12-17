// Agent tool for disability access (#902), the same as Disability access in the menu
(function () {
  AgentTools.register({
    name: "disability_access",
    description: "Disability access and ADA accommodation: a business, website, school, government office or court that isn't accessible or refused a reasonable accommodation, a service animal turned away, no interpreter or captions. " +
      "Records the place, the barrier or need, who was asked and what they said, measurements; shows which law usually applies (ADA Title II, Title III, Section 504), the 180-day agency complaint window and the lawsuit time limit. " +
      "Drafts an accommodation request, a follow-up, a complaint to the Department of Justice or the agency, and a request to a court's ADA coordinator.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ placeKind: government|court|school|funded|business, place, address, state (two letters), need: barrier|website|modification|animal|communication|other, describe, firstOn: YYYY-MM-DD, measurements, notes }" },
      add_events: { type: "array", items: { type: "object" }, description: "[{ date: YYYY-MM-DD, kind: asked|answered|denied|visit|followup|complaint, who, said }]" },
      remove_event: { type: "string", description: "Event id to remove" },
      draft: { type: "string", enum: ["request", "followup", "complaint", "court"] } } },
    edits: true,
    guide: "disability_access handles an ADA or Section 504 access problem or accommodation request: the place, the barrier, the history, the law and deadlines, and drafts.",
    run: async (args, ctx) => {
      const D = DisabilityAccess, steps = [];
      if (args.set || args.add_events || args.remove_event || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = D.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the access problem"); }
      for (const x of Array.isArray(args.add_events) ? args.add_events : []) { const r = D.addEvent(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_events?.length) steps.push(`Added ${args.add_events.length} entr${args.add_events.length === 1 ? "y" : "ies"}`);
      if (args.remove_event) { const r = D.removeEvent(caseData, args.remove_event); if (r.error) return ctx.fail(r.error); steps.push("Removed an entry"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftDisabilityAccessDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: D.read(caseData), law: D.law(caseData), dates: D.dates(caseData), warnings: D.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
