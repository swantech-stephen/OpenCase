// Agent tool for the source check (issue #602): the same searches the Find source buttons start.
AgentTools.register({
  name: "find_sources",
  description: "Check that chronology facts have a source: count the facts that cite a document, and find the document page that backs facts with no source (subagents read the documents and suggest a citation with its quote).",
  parameters: {
    type: "object",
    properties: {
      facts: { type: "array", items: { type: "integer" }, description: "Fact numbers in the chronology (1 = first). Leave out for every fact with no source." },
      retry: { type: "boolean", description: "Also look again for facts already marked no source found" },
      accept: { type: "boolean", description: "Add the citations found to the facts. Only when the person asked for that; otherwise they're left as suggestions to accept." },
      count_only: { type: "boolean", description: "Only report how many facts have a source" }
    }
  },
  edits: true,
  reads: false,   // it keeps what it finds with the case as suggestions, so it is Agent-only (#1336)
  subagents: true,
  guide: "find_sources: how many chronology facts cite a document, and subagents that find the page backing facts with none (suggestions to accept).",
  run: async (args, ctx) => {
    const s = SourceCheck.summary(ctx.caseData);
    const counts = `${s.sourced} of ${s.total} facts cite a document or an admission; ${s.testimony} testimony, ${s.pleaded} only in a pleading, ${s.missing} with no source, ${s.notFound} no source found.`;
    if (args.count_only) return { result: counts, step: `Sources: ${s.sourced} of ${s.total}` };
    const timeline = ctx.caseData.timeline || [];
    const list = Array.isArray(args.facts) && args.facts.length
      ? args.facts.map(n => Number(n) - 1).filter(i => timeline[i])
      : SourceCheck.needing(ctx.caseData, { retry: !!args.retry });
    if (!list.length) return { result: `${counts} Nothing to look for.`, step: "No facts need a source" };
    if (args.accept) { const claim = ctx.claimEdit(); if (claim) return ctx.fail(claim); }
    await Promise.all(list.map(i => findSource(i, { outside: ctx.inPool })));
    const lines = [];
    let added = 0;
    list.forEach(i => {
      const item = timeline[i];
      const r = item && item.sourceSearch;
      const head = `Fact ${i + 1} ("${String(item && item.event || "").slice(0, 60)}")`;
      if (!r) lines.push(`${head}: stopped.`);
      else if (r.state === "found") {
        if (args.accept && SourceCheck.apply(ctx.caseData, i, r.suggestion)) added++;
        lines.push(`${head}: ${r.suggestion.page}, "${r.suggestion.quote.slice(0, 160)}"${args.accept ? " (added)" : " (waiting for the person to accept)"}`);
      } else lines.push(`${head}: ${r.state === "error" ? "couldn't search" : "no source found"}: ${r.reason}`);
    });
    if (added && typeof saveCaseState === "function") { saveCaseState(); renderAll(); }
    return { result: `${lines.join("\n")}\n\n${counts}`, step: `Looked for ${list.length} source${list.length === 1 ? "" : "s"}${added ? `, added ${added}` : ""}` };
  }
});
