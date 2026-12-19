// Agent tool for the household index of important papers, the same as Records → Important papers (#1090)
(function () {
  AgentTools.register({
    name: "important_papers",
    description: "Important papers: where the birth certificates, passports, IDs, Social Security cards, deeds, vehicle titles, wills, powers of attorney, health care directives and insurance policies are kept, " +
      "whose they are, when they expire and who knows where. Lists what's expiring and drafts an 'if something happens to me' list of where everything is. Keeps only the last four of any number.",
    parameters: { type: "object", properties: {
      add: { type: "array", items: { type: "object" }, description: "[{ kind: birth|passport|id|ssn|deed|title|will|poa|health|insurance|accounts|tax|marriage|military|medical|other, whose, label, where, last4, expires, tellWho, notes }]" },
      update: { type: "object", description: "{ id: P1, ...same fields }" },
      remove: { type: "string", description: "Paper id" },
      draft: { type: "boolean", description: "Draft the list of where everything is" } } },
    edits: true,
    guide: "important_papers keeps where the household's important papers are (IDs, deeds, titles, wills), flags expirations and drafts the where-everything-is list.",
    run: async (args, ctx) => {
      const P = ImportantPapers, steps = [];
      if (args.add || args.update || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      for (const f of args.add || []) { const r = P.add(caseData, f); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.paper.id}`); }
      if (args.update) { const { id, ...f } = args.update; const r = P.update(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${id}`); }
      if (args.remove) { const r = P.remove(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { drafted = draftImportantPapersDoc().title; steps.push(`Drafted "${drafted}"`); }
      const A = P.analysis(caseData);
      return { result: { papers: P.read(caseData), expired: A.expired, renewNow: A.renewNow, missingCore: A.missingCore, warnings: P.warnings(caseData), drafted, note: "Scans are added from the panel. Never ask for full ID or account numbers." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
