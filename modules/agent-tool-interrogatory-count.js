// Agent tool for Count interrogatories (#648): the same counts as the window.
(function () {
  AgentTools.register({
    name: "count_interrogatories",
    description: "Counts our and their interrogatories with their discrete subparts against the court's limit (25 federal, 50 in Georgia, …): each one's count and subparts, the running total, the first number past the limit, and our objection to theirs over it. Optionally checks new questions before they're added. Read-only.",
    parameters: { type: "object", properties: {
      add: { type: "array", items: { type: "string" }, description: "New interrogatories we plan to serve, to check whether they'd go over." } } },
    edits: false,
    guide: "count_interrogatories counts interrogatories with discrete subparts against the limit; check before drafting more and when answering theirs.",
    run: async (args) => {
      const law = docLawId();
      const c = InterrogatoryCount.count(caseData, { law });
      const brief = s => ({ total: s.total, over: s.over, overFrom: s.overFrom, left: s.left, items: s.items.map(r => ({ number: r.number, count: r.count, by: r.by, text: r.text.slice(0, 160) })) });
      const result = { limit: c.limit, rule: c.rule, ours: brief(c.ours), theirs: brief(c.theirs), objectionToTheirs: InterrogatoryCount.objection(c) || null };
      if (Array.isArray(args.add) && args.add.length) result.ifAdded = InterrogatoryCount.preview(caseData, args.add, { law });
      return { result, step: { text: `Ours ${c.ours.total} of ${c.limit}, theirs ${c.theirs.total}${c.ours.over || c.theirs.over ? " (over the limit)" : ""}` } };
    }
  });
})();
