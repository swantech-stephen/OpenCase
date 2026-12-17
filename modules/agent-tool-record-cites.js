// Agent tool for the record cite check (#605): the same function as the editor's "Check record cites" button.
AgentTools.register({
  name: "check_record_cites",
  description: "Check that each exhibit page a draft brief or motion cites actually says what the sentence claims (record cites, pin cites). Flags cites to pages that don't exist and sentences the page doesn't support, with a quote from the page.",
  parameters: { type: "object", properties: { draft: { type: "string", description: "The draft's title or id; empty means the open draft" } } },
  edits: false,
  subagents: true,
  guide: "check_record_cites: after drafting, check each exhibit cite says what the sentence claims; fix or soften what isn't supported.",
  run: async (args, ctx) => {
    const drafts = ctx.caseData.drafts || [];
    const q = String(args.draft || "").trim().toLowerCase();
    const draft = q ? drafts.find(d => d.id === args.draft) || drafts.find(d => String(d.title || "").toLowerCase().includes(q))
      : drafts.find(d => d.id === activeDraftId) || drafts[drafts.length - 1];
    if (!draft) return ctx.fail(drafts.length ? `No draft called "${args.draft}". Drafts: ${drafts.map(d => d.title).join("; ")}` : "There are no drafts yet.");
    const out = await checkRecordCites({ draftId: draft.id, outside: ctx.inPool });
    if (out.error) return ctx.fail(out.error);
    const lines = out.results.filter(r => r.verdict !== "supported").map(r => `- ${RecordCites.VERDICTS[r.verdict]}: "${r.claim}" (${r.ref})${r.quote ? ` Page says: "${r.quote}"` : ""}${r.reason ? ` ${r.reason}` : ""}`);
    return { result: `${out.summary}.${lines.length ? "\n" + lines.join("\n") : ""}`, step: `Record cites in ${draft.title}: ${out.summary}` };
  }
});
