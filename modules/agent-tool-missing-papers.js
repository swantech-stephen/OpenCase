// Agent tool for Missing papers (#1228), the same as Missing papers in the menu
(function () {
  AgentTools.register({
    name: "missing_papers",
    description: "Find the gaps in papers that come on a schedule: pay stubs, utility bills and loan statements. Lists, per employer, provider or loan, the weeks or months with no paper (a missing pay stub, a missing bill, a missing statement), and can draft a letter asking for copies.",
    parameters: { type: "object", properties: {
      letter: { type: "string", description: "Series key (from the list) to draft a request letter for; leave out to only list the gaps" } } },
    edits: false,
    guide: "missing_papers lists the missing pay stubs, bills and statements by period; letter drafts a request for one series.",
    run: async (args, ctx) => {
      let drafted = null;
      if (args.letter) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        const r = draftMissingPapersLetter(args.letter);
        if (r.error) return ctx.fail(r.error);
        drafted = r.title;
      }
      const list = missingPapers();
      return { result: { series: list.map(s => ({ key: s.key, label: s.label, comes: (MissingPapers.CADENCES[s.cadence] || {}).label || "not sure yet", papers: s.papers.length, missing: s.gaps.map(g => g.label) })), drafted, note: list.length ? undefined : "No pay stubs, utility bills or loan statements have been read yet." },
        step: { text: drafted ? `Drafted "${drafted}"` : `Checked ${list.length} series for missing papers` } };
    }
  });
})();
