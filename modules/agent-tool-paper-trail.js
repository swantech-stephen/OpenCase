// Agent tool for Paper behind the money: which money lines have a paper, and the page that looks like the paper
// for the ones that don't. Reads by default; links the suggested pages only when told to (accept: true).
(function () {
  AgentTools.register({
    name: "paper_trail",
    description: "Which money lines (payments, receipts, invoices, deposits) have a paper behind them and which were entered with no document: for each line with none, the kept page that prints " +
      "the same amount and a nearby date or matching word. Use it for 'which expenses have no receipt', 'do I have a receipt for everything', 'match my receipts to my payments' or before tax time. " +
      "With accept: true it links each suggested page to its line.",
    parameters: { type: "object", properties: {
      year: { type: "string", description: "The year as YYYY; leave out for every year" },
      accept: { type: "boolean", description: "true to link every suggested page to its line; leave out to only look" },
      ids: { type: "array", items: { type: "string" }, description: "With accept: only these money line ids" } } },
    edits: true,
    guide: "paper_trail lists money lines with no paper and the page that looks like each one's paper; it links them only with accept: true, and only pages it suggested.",
    run: async (args = {}, ctx) => {
      const year = args.year == null ? "" : String(args.year);
      if (year && !/^\d{4}$/.test(year)) return ctx.fail("year is four digits, like 2026.");
      if (args.accept) {
        const blocked = ctx.claimEdit();
        if (blocked) return ctx.fail(blocked);
        const linked = linkSuggestedPapers(year, Array.isArray(args.ids) && args.ids.length ? args.ids.map(String) : null);
        const after = PaperTrail.build(caseData, { year });
        return { result: { linked: linked.map(l => ({ id: l.id, description: l.description, cite: l.cite })), text: PaperTrail.text(after) }, step: linked.length ? `Linked ${linked.length} paper${linked.length === 1 ? "" : "s"} to money lines` : "No suggested papers to link" };
      }
      const r = PaperTrail.build(caseData, { year });
      return { result: { lines: r.lines, withPaper: r.backed, suggested: r.suggested, noPaper: r.bare.map(b => ({ id: b.id, date: b.date, description: b.description, amount: b.amount / 100, looksLike: b.match ? b.match.cite : "", why: b.match ? b.match.why : "" })), text: PaperTrail.text(r) },
        step: r.lines ? `${r.backed} of ${r.lines} money lines have a paper` : "No money lines to check" };
    }
  });
})();
