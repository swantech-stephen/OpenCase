// Agent tool (issue #271): break down the other side's motion or brief, the same run as Motions & trial → Break
// down their brief. It adds nothing to the case but the saved breakdown, so it is offered in Ask mode too.
AgentTools.register({
  name: "break_down_brief",
  description: "Breaks down the other side's motion or brief: lists every claim of fact and of law in it, checks each fact against the record (one subagent each) and each legal citation, and returns each claim's status (supported, contradicted, not in the record, citation problem, no authority cited) with the page it was checked against, plus a response outline.",
  parameters: { type: "object", properties: { document: { type: "string", description: "The document, e.g. Discovery 3 or Exhibit 12 (list_documents gives the names)" } }, required: ["document"] },
  edits: false,
  guide: "break_down_brief: check every claim in their motion or brief against the record and the citations, and get a response outline.",
  run: async (args, ctx) => {
    const run = await runBriefBreakdown(args.document, { outside: ctx.inPool });
    const result = {
      title: run.title,
      summary: BriefBreakdown.summary(run.claims),
      claims: run.claims.map(c => ({ status: (BriefBreakdown.STATUS[c.status] || {}).label || c.status, claim: c.quote, page: c.page, checkedAgainst: c.checkedPage || "", recordSays: c.checkedQuote || "", note: c.note || "" })),
      outline: BriefBreakdown.outline(run)
    };
    return { result, step: { text: `Broke down ${run.ref}: ${result.summary}`, open: "brief-breakdown" } };
  }
});
