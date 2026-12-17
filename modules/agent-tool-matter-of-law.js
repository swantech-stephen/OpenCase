// Agent tool for judgment as a matter of law / directed verdict (#734): same grounds, suggestions, deadline and drafts as the window.
(function () {
  AgentTools.register({
    name: "judgment_as_matter_of_law",
    description: "Ask the judge to decide an issue without the jury because the other side has no real evidence for it: judgment as a matter of law (Rule 50(a)) or directed verdict, " +
      "when they rest and at the close of evidence, then the renewed motion or JNOV after the verdict (only on grounds raised before). Suggests grounds from the proof chart; script, motions, deadline.",
    parameters: {
      type: "object",
      properties: {
        addGrounds: { type: "array", items: { type: "object", properties: { text: { type: "string" }, why: { type: "string" }, cite: { type: "string" }, elementId: { type: "string" }, raisedOn: { type: "string" }, raisedAgainOn: { type: "string" } }, required: ["text"] } },
        useSuggestions: { type: "boolean", description: "Add every strong suggestion from the proof chart" },
        raised: { type: "object", properties: { ids: { type: "array", items: { type: "string" } }, on: { type: "string" }, again: { type: "boolean" } }, description: "Mark grounds raised in court on a date" },
        judgmentOn: { type: "string", description: "YYYY-MM-DD" }, renewedOn: { type: "string" }, newTrial: { type: "boolean" },
        outcome: { type: "string", enum: Object.keys(MatterOfLaw.OUTCOMES) },
        draft: { type: "string", enum: ["first", "renewed"] }
      }
    },
    edits: true,
    subagents: true,
    guide: "At trial, use judgment_as_matter_of_law when the other side hasn't proved an element; raise it before the jury gets the case so it can be renewed.",
    run: async (args, ctx) => {
      const M = MatterOfLaw, o = jmOpts();
      const fields = Object.fromEntries(["judgmentOn", "renewedOn", "newTrial", "outcome"].filter(k => args[k] != null).map(k => [k, args[k]]));
      const adds = Array.isArray(args.addGrounds) ? args.addGrounds : [];
      let drafted = null;
      if (adds.length || args.useSuggestions || args.raised || Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (args.useSuggestions) for (const s of M.suggestions(caseData).filter(s => s.strength === "strong")) M.addGround(caseData, { elementId: s.elementId, text: s.text });
        for (const g of adds) { const r = M.addGround(caseData, g); if (r.error) return ctx.fail(r.error); }
        if (args.raised && args.raised.on) for (const id of (args.raised.ids || M.state(caseData).grounds.map(g => g.id))) M.setGround(caseData, id, { [args.raised.again ? "raisedAgainOn" : "raisedOn"]: args.raised.on });
        M.set(caseData, fields);
        if (args.draft) drafted = draftMatterOfLaw(args.draft === "renewed");
        saveCaseState();
      }
      return { result: { ...M.state(caseData), suggestions: M.suggestions(caseData), renewBy: M.renewBy(caseData, o), renewable: M.renewable(caseData).map(g => g.id),
        script: M.scriptText(caseData, o), warnings: M.warnings(caseData, o), drafted, note: "This is information, not legal advice." },
        step: { text: drafted ? `Drafted: ${drafted.title}` : "Checked judgment as a matter of law" } };
    }
  });
})();
