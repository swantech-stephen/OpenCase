// Agent tool: translate a document page (issue #310), the same thing as the page viewer's "Translate (unofficial)"
AgentTools.register({
  name: "translate_page",
  description: "Make an unofficial translation of one page of a document or exhibit and keep it on the page, beside the original. Never use it for papers drafted for court.",
  parameters: {
    type: "object", required: ["ref", "page", "language"],
    properties: {
      ref: { type: "string", description: "The exhibit or document, e.g. 'Exhibit 3' or its name" },
      page: { type: "integer", description: "Page number, from 1" },
      language: { type: "string", enum: I18n.LANGUAGES.map(l => l.id), description: "Language to translate into" }
    }
  },
  edits: true,
  subagents: true,
  guide: "translate_page makes an unofficial translation of a page (kept beside the original, never replaces it).",
  run: async (args, ctx) => {
    const found = DiscoveryAudit.findDocument(caseData, args.ref);
    if (!found) return ctx.fail(`No exhibit or document called "${args.ref}".`);
    const index = Math.max(0, (args.page | 0) - 1);
    { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
    const entry = await translatePage(found.doc, index, args.language, { outside: ctx.inPool });
    return { result: { language: args.language, translation: entry.text.slice(0, 4000), note: PageTranslate.NOTE }, step: `Translated ${args.ref}, page ${index + 1} (unofficial)` };
  }
});
