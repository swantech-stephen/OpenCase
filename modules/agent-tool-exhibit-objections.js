// Agent tools: exhibit_objections, set_exhibit_objection. What Motions & trial → Objections to their exhibits does
// (open-exhibit-objections.js): list their exhibits with the suggested objections, add exhibits, tick objections.
(function () {
  AgentTools.register({
    name: "exhibit_objections",
    description: "Lists the other side's trial exhibits with the objections worth considering for each (authentication, hearsay, relevance, best evidence, unfair prejudice, not produced in discovery), " +
      "the rule and a reason, and which are ticked. Can add exhibits from their exhibit list (paste the list) and draft the written objections.",
    parameters: {
      type: "object",
      properties: {
        add_list: { type: "string", description: "Their exhibit list to add, one exhibit a line (optional)." },
        draft: { type: "boolean", description: "Draft the written objections from the ticked ones." }
      }
    },
    edits: true,
    subagents: true,
    guide: "exhibit_objections lists their exhibits and suggested objections; the person decides which to make (set_exhibit_objection ticks one).",
    run: async (args, ctx) => {
      let added = 0, draft = null;
      if (args.add_list || args.draft) {
        const blocked = ctx.claimEdit();
        if (blocked) return ctx.fail(blocked);
      }
      if (args.add_list) added = ExhibitObjections.add(caseData, ExhibitObjections.parseList(args.add_list)).length;
      if (args.draft) draft = draftExhibitObjections();
      if (added) saveCaseState();
      const exhibits = ExhibitObjections.list(caseData).map(r => ({
        label: r.label, description: r.description, produced: ExhibitObjections.produced(caseData, r),
        ticked: ExhibitObjections.chosen(caseData, r).map(o => o.label),
        suggested: ExhibitObjections.suggest(caseData, r).filter(s => s.strength === "strong").map(s => ({ ground: s.ground, rule: s.cite, reason: s.reason }))
      }));
      return {
        result: { exhibits, summary: ExhibitObjections.summary(caseData), ...(added ? { added } : {}), ...(draft ? { draft: draft.title } : {}) },
        step: { text: `${exhibits.length} of their exhibits${added ? `, ${added} added` : ""}${draft ? ", objections drafted" : ""}` }
      };
    }
  });

  AgentTools.register({
    name: "set_exhibit_objection",
    description: "Ticks or unticks an objection to one of the other side's exhibits, with the reason.",
    parameters: {
      type: "object",
      required: ["exhibit", "ground"],
      properties: {
        exhibit: { type: "string", description: "Their exhibit's label, as exhibit_objections lists it (\"D-3\")." },
        ground: { type: "string", enum: ExhibitObjections.GROUND_IDS, description: "notProduced, auth, hearsay, relevance, best or prejudice" },
        on: { type: "boolean", description: "true to make the objection (default), false to drop it" },
        reason: { type: "string", description: "Why, from the case, in plain words." }
      }
    },
    edits: true,
    subagents: true,
    guide: "set_exhibit_objection ticks an objection the person asked for; don't tick ones they didn't.",
    run: async (args, ctx) => {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const row = ExhibitObjections.setObjection(caseData, args.exhibit, args.ground, { on: args.on !== false, reason: args.reason });
      if (!row) return ctx.fail(`No exhibit "${args.exhibit}" on their list, or no ground "${args.ground}".`);
      saveCaseState();
      return { result: { exhibit: row.label, ticked: ExhibitObjections.chosen(caseData, row).map(o => o.label) }, step: { text: `Exhibit ${row.label}: ${args.on === false ? "dropped" : "objected"} (${args.ground})` } };
    }
  });
})();
