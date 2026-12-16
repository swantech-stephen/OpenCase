// Agent tools for motions to reconsider, for a new trial or for relief (#532), the same as the window
(function () {
  AgentTools.register({
    name: "reconsideration",
    description: "Ask the judge to reconsider a ruling, alter or amend a judgment, grant a new trial or relief from judgment: lists the motions with their deadlines, how each may change the appeal deadline, the grounds that fit and what's missing. Read only.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "reconsideration lists motions after a ruling (reconsider, new trial, relief) with deadlines and appeal effect.",
    run: async () => {
      const law = Reconsideration.lawFor(caseData);
      const motions = Reconsideration.list(caseData).map(m => ({ ...m, deadline: Reconsideration.deadline(caseData, m, law), issues: Reconsideration.check(caseData, m, { today: new Date().toISOString().slice(0, 10) }), groundsThatFit: Reconsideration.groundsFor(m.kind).map(g => ({ id: g.id, label: g.label, ask: g.ask })) }));
      return { result: { law, kinds: Object.fromEntries(Object.entries(Reconsideration.KINDS).map(([k, v]) => [k, v.label])), motions, check: Reconsideration.CHECK } };
    }
  });
  AgentTools.register({
    name: "draft_reconsideration",
    description: "Start or fill in a motion to reconsider, alter or amend, for a new trial or for relief from judgment: the ruling (title, date entered, its own words), days under the court's rule, grounds with record cites (exhibits, transcript pages), then draft the motion and a proposed order.",
    parameters: { type: "object", properties: {
      id: { type: "string", description: "An existing motion (RC1); omit to start one" },
      kind: { type: "string", enum: ["reconsider", "alter-amend", "new-trial", "relief"] },
      rulingTitle: { type: "string" }, rulingDate: { type: "string", description: "YYYY-MM-DD the ruling was entered" }, rulingQuote: { type: "string" },
      days: { type: "number" },
      grounds: { type: "array", items: { type: "object", properties: { kind: { type: "string", enum: Object.keys(self.Reconsideration ? Reconsideration.GROUNDS : {}) }, text: { type: "string" }, cites: { type: "array", items: { type: "string" } } } } },
      draft: { type: "boolean" }, order: { type: "boolean", description: "Also draft a proposed order" } } },
    edits: true,
    guide: "draft_reconsideration builds and drafts a motion after a ruling with record-cited grounds.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const ruling = { ...(args.rulingTitle ? { title: args.rulingTitle } : {}), ...(args.rulingDate ? { date: args.rulingDate } : {}), ...(args.rulingQuote ? { quote: args.rulingQuote } : {}) };
      let m = args.id ? Reconsideration.get(caseData, args.id) : null;
      if (args.id && !m) return ctx.fail(`No motion ${args.id}.`);
      if (!m) m = addReconsideration({ kind: args.kind, ruling, days: args.days });
      else updateReconsideration(m.id, { ...(args.kind ? { kind: args.kind } : {}), ruling, ...(args.days ? { days: args.days } : {}) });
      const bad = [];
      (args.grounds || []).forEach(g => { if (!addReconsiderationGround(m.id, g)) bad.push(g.kind); });
      let drafted = [];
      if (args.draft) drafted.push(draftReconsideration(m.id).draft.title);
      if (args.order) drafted.push(draftReconsideration(m.id, { order: true }).draft.title);
      return { result: { motion: Reconsideration.get(caseData, m.id), deadline: Reconsideration.deadline(caseData, m), issues: Reconsideration.check(caseData, m), unknownGrounds: bad, drafted },
        step: { text: drafted.length ? `Drafted ${drafted.join(" and ")}` : `Updated ${m.id}` } };
    }
  });
})();
