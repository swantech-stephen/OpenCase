// Agent tool for fees and expenses after the case (#661): the same grounds, deadlines, totals and papers as the window.
(function () {
  AgentTools.register({
    name: "draft_fee_motion",
    rules: ["US", "GA"],
    description: "After a judgment or dismissal: the grounds and deadlines to ask the court for attorney's fees or expenses of litigation (Rule 54(d)(2), " +
      "O.C.G.A. § 9-15-14), the itemized fees and expenses from Time and costs, the bad-faith or frivolous conduct from the chronology, and the motion, declaration and proposed order.",
    parameters: {
      type: "object",
      properties: {
        finalOn: { type: "string", description: "YYYY-MM-DD the judgment or dismissal was entered" },
        grounds: { type: "array", items: { type: "string" }, description: "Ground ids: rule54, bad-faith (federal); 9-15-14, 13-6-11 (Georgia)" },
        basis: { type: "string", description: "Statute, rule or contract clause allowing fees" },
        facts: { type: "array", items: { type: "number" }, description: "Chronology indexes showing the conduct" },
        excluded: { type: "array", items: { type: "string" }, description: "Time and costs entry ids to leave out" },
        filedOn: { type: "string" },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "To ask for attorney's fees or litigation expenses after a judgment or dismissal, use draft_fee_motion.",
    run: async (args, ctx) => {
      const law = lawGaUs();
      const fields = Object.fromEntries(["finalOn", "grounds", "basis", "facts", "excluded", "filedOn"].filter(k => args[k] != null).map(k => [k, args[k]]));
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        FeeMotion.set(caseData, fields);
        saveCaseState();
      }
      const drafted = args.draft ? draftFeeMotion() : null;
      if (drafted && drafted.error) return ctx.fail(drafted.error);
      const t = FeeMotion.totals(caseData);
      return { result: { finalOn: FeeMotion.finalOn(caseData), grounds: FeeMotion.grounds(law), deadlines: FeeMotion.deadlines(caseData, law).map(d => ({ id: d.id, cite: d.cite, due: d.due })),
        totals: { fees: Damages.money(t.fees), expenses: Damages.money(t.expenses), total: Damages.money(t.total) }, lines: FeeMotion.lines(caseData).map(l => ({ id: l.id, date: l.date, kind: l.kind, description: l.description, amount: Damages.money(l.amount), included: l.included })),
        factCandidates: FeeMotion.factCandidates(caseData).slice(0, 40), missing: FeeMotion.missing(caseData, { law }), drafted, note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted ${drafted.titles.length} papers` : `Fees and expenses: ${Damages.money(t.total)}` } };
    }
  });
})();
