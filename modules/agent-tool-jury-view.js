// Agent tool for a jury view (#761), the same as Before trial → Ask for a jury view
(function () {
  AgentTools.register({
    name: "jury_view",
    description: "Ask the court to let the jury visit or see a place in person (a jury view or site visit of the scene): why, what changed, alternatives like photos or video, logistics, and a motion with a proposed order.",
    parameters: { type: "object", properties: {
      place: { type: "string" }, address: { type: "string" }, why: { type: "string" }, changed: { type: "string" }, alternatives: { type: "string" },
      logistics: { type: "object", description: "transport, reporter, timing, safety" }, filedOn: { type: "string" }, ruling: { type: "string", enum: Object.keys(JuryView.RULINGS) },
      draft: { type: "string", enum: ["motion", "order"] } } },
    edits: true,
    guide: "jury_view plans and drafts a motion for the jury to view a place.",
    run: async (args, ctx) => {
      const fields = {};
      ["place", "address", "why", "changed", "alternatives", "logistics", "filedOn", "ruling"].forEach(k => { if (args[k] !== undefined) fields[k] = args[k]; });
      if (Object.keys(fields).length || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (Object.keys(fields).length) { const r = JuryView.set(caseData, fields); if (r.error) return ctx.fail(r.error); saveCaseState(); }
      let drafted = null;
      if (args.draft) { const r = draftJuryView(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; }
      return { result: { juryView: JuryView.state(caseData), media: JuryView.media(caseData), alternatives: JuryView.ALTERNATIVES, warnings: JuryView.warnings(caseData), drafted },
        step: drafted ? { text: `Drafted "${drafted}"` } : Object.keys(fields).length ? { text: "Updated the jury view plan" } : undefined };
    }
  });
})();
