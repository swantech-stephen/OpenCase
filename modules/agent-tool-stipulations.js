// Agent tools for stipulations (#478): read them with suggestions, and add one, the same as the Stipulations window.
(function () {
  AgentTools.register({
    name: "list_stipulations",
    description: "Reads the stipulations (facts both sides agree on, with where each agreement came from and whether it's signed) and suggests more from facts they admitted and correspondence that says they agreed.",
    parameters: { type: "object", properties: { ...ToolRouter.PAGE_ARGS } },
    edits: false,
    guide: "list_stipulations shows the agreed facts and what else could be stipulated.",
    run: async (args = {}) => {
      // The stipulations themselves come whole unless there are many; the suggestions (one per admitted fact) come a page at a time
      const say = s => `${s.text || ""} ${s.sourceLabel || ""} ${s.status || ""}`;
      const own = ToolRouter.page(Stipulations.list(caseData), { query: args.query }, { limit: 60, max: 60, tool: "list_stipulations", noun: "stipulations", text: say });
      const sug = ToolRouter.page(Stipulations.candidates(caseData).map(({ text, source, sourceLabel, needsRewording }) => ({ text, source, sourceLabel, needsRewording: !!needsRewording })), args, { limit: 25, tool: "list_stipulations", noun: "suggestions", text: say });
      return { result: { ok: true, stipulations: own.rows, ...(own.info.shown != null ? { stipulationsShown: `${own.info.shown} of ${own.info.matched ?? own.info.total}; narrow with a query` } : {}), suggestions: sug.rows, suggestionsPage: sug.info, ...Stipulations.summary(caseData) } };
    }
  });

  AgentTools.register({
    name: "add_stipulation",
    description: "Adds a stipulation, a fact both sides agree on, like Add in the Stipulations window. Only add what the record shows they agreed to (an admission, a letter, a conference note, a signed stipulation), worded exactly as agreed, and say where.",
    parameters: { type: "object", properties: {
      text: { type: "string", description: "The agreed fact, worded as agreed" },
      source: { type: "string", enum: Object.keys(Stipulations.SOURCES) },
      source_label: { type: "string", description: "Where the agreement is, such as 'Email of May 2, 2026' or 'Fact 4, admitted'" },
      fact: { type: "number", description: "The chronology fact number this stipulates, if any" },
      signed: { type: "boolean" } }, required: ["text", "source", "source_label"] },
    edits: true,
    guide: "add_stipulation records an agreed fact with its source; never add one the record doesn't show.",
    run: async (args, ctx) => {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      let factUid = "";
      if (args.fact) {
        const e = (caseData.timeline || [])[Number(args.fact) - 1];
        if (!e || typeof e !== "object") return ctx.fail(`No fact ${args.fact} in the chronology.`);
        if (!e.uid) e.uid = `ev-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
        factUid = e.uid;
      }
      const out = addStipulation({ text: args.text, source: args.source, sourceLabel: args.source_label, factUid, ref: factUid, signed: args.signed });
      if (out.error) return ctx.fail(out.error);
      return { result: { ok: true, id: out.entry.id }, step: { text: `Stipulation ${out.entry.id}: ${out.entry.text.slice(0, 80)}` } };
    }
  });
})();
