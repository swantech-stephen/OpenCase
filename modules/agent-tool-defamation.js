// Agent tool for defamation (#899), the same as Defamation in the menu
(function () {
  AgentTools.register({
    name: "defamation",
    description: "Defamation, libel or slander: someone posted a lie or said something false about me (a review, a Facebook post, an article, a letter to my employer) that hurt my reputation or cost me customers, clients or a job. " +
      "Records each statement's exact words, where and when it was published, who saw it and why it's false; the harm; the state's short time limit from each publication; retraction-request rules; anti-SLAPP and opinion warnings. " +
      "Drafts a retraction and removal demand, a preservation request to the platform, and a timeline of the statements.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ speaker, speakerKind: person|business|media, state (two letters), harm, retractionSentOn: YYYY-MM-DD, notes }" },
      add_statements: { type: "array", items: { type: "object" }, description: "[{ words (exact), where, url, publishedOn: YYYY-MM-DD, kind: written|spoken, seenBy, why (why it's false), proof }]" },
      remove_statement: { type: "string", description: "Statement id to remove" },
      draft: { type: "string", enum: ["retraction", "preserve", "timeline"] },
      platform: { type: "string", description: "For draft preserve: the platform's name" } } },
    edits: true,
    guide: "defamation records false statements about the user with their dates and why they're false, shows the time limit per statement, and drafts a retraction demand, a preservation request and a timeline.",
    run: async (args, ctx) => {
      const D = Defamation, steps = [];
      if (args.set || args.add_statements || args.remove_statement || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = D.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the defamation details"); }
      for (const x of Array.isArray(args.add_statements) ? args.add_statements : []) { const r = D.addStatement(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_statements?.length) steps.push(`Added ${args.add_statements.length} statement${args.add_statements.length === 1 ? "" : "s"}`);
      if (args.remove_statement) { const r = D.removeStatement(caseData, args.remove_statement); if (r.error) return ctx.fail(r.error); steps.push("Removed a statement"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftDefamationDoc(args.draft, { platform: args.platform }); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: D.read(caseData), dates: D.dates(caseData), retraction: D.retractionRule(caseData), warnings: D.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
