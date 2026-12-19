// Agent tool for proving damages after a default (#768), the same as Prove damages after a default
(function () {
  AgentTools.register({
    name: "default_damages",
    description: "After a default, prove the damages: a hearing on damages (prove-up), which items have an exhibit or witness and which don't, notice of the hearing, and the declaration or affidavit of damages, exhibit list and proposed default judgment.",
    parameters: { type: "object", properties: {
      on: { type: "string", description: "Hearing date YYYY-MM-DD" }, time: { type: "string" }, sumCertain: { type: "boolean" }, appeared: { type: "boolean" },
      noticeSentOn: { type: "string" }, costs: { type: "string" }, declarant: { type: "string" },
      testimony: { type: "object", description: "{ damagesLineId: who will testify to it }" },
      draft: { type: "string", enum: ["declaration", "exhibits", "judgment"] } } },
    edits: true,
    guide: "default_damages builds the proof of damages after a default and drafts the papers.",
    run: async (args, ctx) => {
      const fields = {};
      ["on", "time", "sumCertain", "appeared", "noticeSentOn", "costs", "declarant", "testimony"].forEach(k => { if (args[k] !== undefined) fields[k] = args[k]; });
      if (Object.keys(fields).length || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (Object.keys(fields).length) { const r = DefaultDamages.set(caseData, fields); if (r.error) return ctx.fail(r.error); saveCaseState(); }
      let drafted = null;
      if (args.draft) { const r = draftDefaultDamages(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; }
      const s = DefaultDamages.summary(caseData), money = Damages.money;
      return { result: { hearing: DefaultDamages.state(caseData), items: DefaultDamages.items(caseData).map(i => ({ id: i.id, item: i.description || i.category, amount: money(i.amount), proof: i.proof, by: i.by })),
        total: money(s.total), checklist: DefaultDamages.checklist(caseData), warnings: DefaultDamages.warnings(caseData, { law: docLawId() }), drafted },
        step: drafted ? { text: `Drafted "${drafted}"` } : Object.keys(fields).length ? { text: "Updated the damages hearing plan" } : undefined };
    }
  });
})();
