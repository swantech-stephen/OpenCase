// Agent tools for motions in limine (#501), the same as the Motions in limine window
(function () {
  AgentTools.register({
    name: "motions_in_limine",
    description: "Motions in limine before trial (keep evidence out, or get it ruled in): topics already added with their rule and ruling, and topics found in the case (documents they never produced, productions after discovery closed, character attacks in their filings). Read only.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "motions_in_limine lists limine topics, suggestions from the record and rulings.",
    run: async () => ({ result: { law: Limine.lawOf(caseData), grounds: Object.fromEntries(Object.entries(Limine.GROUNDS).map(([k, g]) => [k, g.label])),
      topics: Limine.list(caseData).map(m => ({ ...m, rule: Limine.ruleFor(m.ground, Limine.lawOf(caseData)), missing: Limine.check(m) })), suggestions: Limine.suggest(caseData), check: Limine.CHECK } })
  });
  AgentTools.register({
    name: "draft_motion_in_limine",
    description: "Add a motion in limine topic (ground, what evidence, why from the record, record cites), record the judge's ruling on one, or draft the motion (one topic or an omnibus motion) and a proposed order.",
    parameters: { type: "object", properties: {
      add: { type: "object", properties: { ground: { type: "string", enum: Object.keys(self.Limine ? Limine.GROUNDS : {}) }, what: { type: "string" }, why: { type: "string" }, cites: { type: "array", items: { type: "string" } } } },
      ruling: { type: "object", properties: { id: { type: "string" }, result: { type: "string", enum: ["", "granted", "denied", "partial", "reserved"] }, date: { type: "string" }, notes: { type: "string" } } },
      draft: { type: "boolean" }, ids: { type: "array", items: { type: "string" }, description: "Topics to include (default all)" }, order: { type: "boolean" } } },
    edits: true,
    guide: "draft_motion_in_limine adds topics, records rulings and drafts the motion.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const out = {};
      if (args.add) { const r = addLimineTopic(args.add); if (r.error) return ctx.fail(r.error); out.added = r.motion; }
      if (args.ruling) { const r = ruleOnLimine(args.ruling.id, args.ruling); if (r.error) return ctx.fail(r.error); out.ruled = r.motion; }
      if (args.draft) { const r = draftLimine({ ids: args.ids }); if (r.error) return ctx.fail(r.error); out.drafted = r.draft.title; out.missing = r.issues; }
      if (args.order) { const r = draftLimine({ ids: args.ids, order: true }); if (!r.error) out.order = r.draft.title; }
      return { result: out, step: { text: out.drafted ? `Drafted ${out.drafted}` : out.added ? `Added ${out.added.id}` : "Updated motions in limine" } };
    }
  });
})();
