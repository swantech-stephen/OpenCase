// Agent tool for a wrong screening report, the same as Screening report errors in the menu (#915)
(function () {
  AgentTools.register({
    name: "screening_report",
    description: "A tenant screening or background check report is wrong and I was turned down for an apartment, a rental application or a job: someone else's record, a dismissed or sealed case, an old eviction or arrest, or an eviction I won. " +
      "Records the denial, the screening company and each wrong item; shows the free-copy, reinvestigation and lawsuit dates under the Fair Credit Reporting Act; drafts a request for the report, a dispute and a letter asking the landlord or employer to reconsider.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ purpose: rental|job|other, user (landlord or employer), company, companyAddress, deniedOn, noticeOn, preAdverseOn, reportRequestedOn, reportReceivedOn, disputeSentOn, disputeReceivedOn, moreInfoOn, resultsOn, notes }" },
      add_items: { type: "array", items: { type: "object" }, description: "Wrong items: [{ what, problem: notme|dismissed|old|outcome|duplicate|other, fix }]" },
      add_events: { type: "array", items: { type: "object" }, description: "[{ date: YYYY-MM-DD, kind: call|letter|email|online|other, who, said }]" },
      remove: { type: "string", description: "id of an item or contact" },
      draft: { type: "string", enum: ["request", "dispute", "user"] } } },
    edits: true,
    guide: "screening_report handles a wrong tenant screening or background check report: the denial, wrong items, FCRA dates and drafts.",
    run: async (args, ctx) => {
      const S = ScreeningReport, steps = [];
      if (args.set || args.add_items || args.add_events || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = S.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the screening report"); }
      for (const x of Array.isArray(args.add_items) ? args.add_items : []) { const r = S.addItem(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_items?.length) steps.push(`Added ${args.add_items.length} wrong item${args.add_items.length === 1 ? "" : "s"}`);
      for (const x of Array.isArray(args.add_events) ? args.add_events : []) { const r = S.addEvent(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_events?.length) steps.push(`Added ${args.add_events.length} contact${args.add_events.length === 1 ? "" : "s"}`);
      if (args.remove) { const r = S.remove(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed an entry"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftScreeningReportDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: S.read(caseData), dates: S.dates(caseData), warnings: S.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
