// Agent tools for judicial notice (#520), the same as the Judicial notice window
(function () {
  AgentTools.register({
    name: "judicial_notice_status",
    rules: ["US", "GA"],
    description: "Lists exhibits that could support judicial notice (court records, government websites, official weather records, maps: facts proved without a witness) and the facts already in the request for judicial notice.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "judicial_notice_status finds court, government, weather and map sources for judicial notice.",
    run: async () => ({ result: { rule: JudicialNotice.rulesOf(judicialNoticeLaw()).cite,
      sources: JudicialNotice.suggestions(caseData, CaseDocs.exhibits(caseData)).map(({ exhibit, name, kind, url, at, requested }) => ({ exhibit, name, kind, url, at, requested })),
      facts: JudicialNotice.list(caseData) } })
  });
  AgentTools.register({
    name: "add_judicial_notice_fact",
    rules: ["US", "GA"],
    description: "Adds a fact to the request for judicial notice, with its source exhibit, and marks the chronology facts it covers (by their index, 0-based) so trial prep knows they need no witness. Or drafts the request (draft: true).",
    parameters: { type: "object", properties: {
      text: { type: "string", description: "The fact, one narrow sentence" }, exhibit: { type: "string", description: "e.g. Exhibit 3" },
      kind: { type: "string", enum: Object.keys(JudicialNotice.KINDS) }, factIndexes: { type: "array", items: { type: "number" } },
      draft: { type: "boolean", description: "Draft the request for judicial notice instead" } } },
    edits: true,
    guide: "add_judicial_notice_fact builds and drafts the request for judicial notice; it files nothing.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.draft) {
        const out = draftJudicialNoticeRequest();
        return out.error ? ctx.fail(out.error) : { result: { ok: true, draft: out.draft.title }, step: { text: "Drafted the request for judicial notice" } };
      }
      const out = addJudicialNoticeFact(args);
      return out.error ? ctx.fail(out.error) : { result: { ok: true, id: out.fact.id }, step: { text: `Judicial notice ${out.fact.id}` } };
    }
  });
})();
