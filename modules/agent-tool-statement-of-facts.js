// Agent tool for the Statement of Facts (#607): the same function as the Write menu item.
AgentTools.register({
  name: "draft_statement_of_facts",
  description: "Draft a brief's Statement of Facts from the chronology: sourced facts in date order, each sentence with its record cite (exhibit page or admission), and a list of facts left out because they have no source.",
  parameters: { type: "object", properties: { preview: { type: "boolean", description: "Only show the text; don't make a draft" } } },
  edits: true,
  subagents: true,
  guide: "draft_statement_of_facts: the Statement of Facts from the chronology's sourced facts, each with its cite; preview: true to show it first.",
  run: async (args, ctx) => {
    if (!(ctx.caseData.timeline || []).length) return ctx.fail("The chronology is empty.");
    if (args.preview) return { result: StatementOfFacts.text(ctx.caseData), step: "Previewed the Statement of Facts" };
    const claim = ctx.claimEdit();
    if (claim) return ctx.fail(claim);
    const r = makeStatementOfFacts({ open: false });
    return { result: `Made the draft "Statement of Facts" with ${r.used} facts; ${r.left} left out for lack of a source (listed at the end of the draft). Suggest Check record cites (check_record_cites) next.\n\n${StatementOfFacts.text(ctx.caseData)}`, step: `Drafted the Statement of Facts (${r.used} facts)` };
  }
});
