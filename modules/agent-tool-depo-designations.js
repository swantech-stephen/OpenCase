// Agent tools for deposition designations (issue #565): the same functions the window's buttons call.
AgentTools.register({
  name: "list_depo_designations",
  description: "List the deposition designations (page:line ranges to read at trial), their counter-designations, objections and rulings, merged per side, and the reading script order. Can draft the designation list or the reading script.",
  parameters: { type: "object", properties: {
    exhibit: { type: "string", description: "A transcript, e.g. Exhibit 9 (all when left out)" },
    draft: { type: "string", enum: ["", "designations", "counter", "script"], description: "Also save a draft: our designation list, the counter-designations, or the reading script for the exhibit" }
  } },
  edits: false,
  subagents: true,
  guide: "list_depo_designations: deposition page:line designations to read at trial, merged, with the reading order; can draft the list or script.",
  run: async (args = {}, ctx) => {
    const c = ctx.caseData || caseData;
    const ids = args.exhibit ? [args.exhibit] : DepoDesignations.exhibits(c);
    const transcripts = ids.map(id => {
      const ex = Depositions.find(c, id);
      if (!ex) return { exhibit: id, error: `${id} isn't marked as a deposition transcript.` };
      const brief = r => ({ cite: r.cite, by: r.by, purpose: r.purpose, text: r.text.slice(0, 300) });
      return { exhibit: ex.id, witness: ex.deposition.witness, entries: DepoDesignations.list(c, { exhibit: ex.id }), script: DepoDesignations.script(c, ex.id).map(brief) };
    });
    let drafted = null;
    if (args.draft === "designations") drafted = draftDepoDesignations("ours");
    else if (args.draft === "counter") drafted = draftDepoDesignations("theirs");
    else if (args.draft === "script" && ids[0]) drafted = draftDepoReadingScript(ids[0]);
    const available = Depositions.transcripts(c).map(ex => ({ exhibit: ex.id, witness: ex.deposition.witness }));
    return { result: { transcripts, available, drafted }, step: `${transcripts.reduce((n, t) => n + (t.entries ? t.entries.length : 0), 0)} designation(s)${drafted ? `; drafted ${drafted}` : ""}` };
  }
});

AgentTools.register({
  name: "designate_deposition",
  description: "Designate page:line ranges of a deposition transcript to read at trial (ours), or record the other side's counter-designation, an objection or the judge's ruling; or remove one. Say the purpose: the element or admission it proves.",
  parameters: { type: "object", properties: {
    exhibit: { type: "string", description: "The transcript, e.g. Exhibit 9" },
    from: { type: "string", description: "First line, page:line, e.g. 42:7" },
    to: { type: "string", description: "Last line, page:line" },
    by: { type: "string", enum: ["ours", "theirs"], description: "ours, or theirs for a counter-designation" },
    purpose: { type: "string", description: "What it proves, e.g. 'admits the lease was signed (element 2)'" },
    objection: { type: "string" },
    id: { type: "string", description: "An existing designation, to set objection or ruling, or remove" },
    ruling: { type: "string", enum: ["", "overruled", "sustained", "withdrawn"] },
    remove: { type: "boolean" }
  } },
  edits: true,
  subagents: true,
  guide: "designate_deposition: add a page:line range to read at trial with its purpose (or a counter, objection, ruling, remove by id).",
  run: async (args = {}, ctx) => {
    { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
    if (args.id) {
      if (args.remove) return removeDepoDesignation(args.id) ? { result: { removed: args.id }, step: "Removed a designation" } : ctx.fail(`No designation ${args.id}.`);
      const d = setDepoDesignation(args.id, Object.fromEntries(["purpose", "objection", "ruling"].filter(k => k in args).map(k => [k, args[k]])));
      return d ? { result: { updated: d }, step: `Updated ${d.from}–${d.to}` } : ctx.fail(`No designation ${args.id}.`);
    }
    const out = addDepoDesignation({ exhibit: args.exhibit, from: args.from, to: args.to, by: args.by, purpose: args.purpose, objection: args.objection });
    if (out.error) return ctx.fail(out.error);
    return { result: { added: out.entry, cite: out.cite, text: out.text.slice(0, 400) }, step: `Designated ${out.cite}` };
  }
});
