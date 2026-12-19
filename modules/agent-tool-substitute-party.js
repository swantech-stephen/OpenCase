// Agent tool for substituting a party (#682): the same events, 90-day clock, warnings and drafts as the window.
(function () {
  AgentTools.register({
    name: "substitute_party",
    description: "A party died, became incapacitated, or is a minor: records it, the statement of death and the representative (executor, administrator, guardian, next friend), " +
      "the 90-day deadline to move to substitute in federal court, and drafts the statement of death, the motion to substitute, or the motion to appoint a next friend.",
    parameters: {
      type: "object",
      properties: {
        add: { type: "object", properties: { kind: { type: "string", enum: ["death", "incapacity", "minor"] }, party: { type: "string" }, side: { type: "string", enum: ["plaintiff", "defendant"] },
          date: { type: "string" }, suggestionServedOn: { type: "string" }, representative: { type: "string" }, capacity: { type: "string" }, appointedBy: { type: "string" } }, required: ["party"] },
        edit: { type: "object", properties: { id: { type: "string" }, date: { type: "string" }, suggestionServedOn: { type: "string" }, representative: { type: "string" }, capacity: { type: "string" }, appointedBy: { type: "string" }, movedOn: { type: "string" } }, required: ["id"] },
        draft: { type: "object", properties: { id: { type: "string" }, what: { type: "string", enum: ["suggestion", "motion"] } }, required: ["id"] }
      }
    },
    edits: true,
    subagents: true,
    guide: "When a party died, became incapacitated, or is a minor (substitution, next friend), use substitute_party.",
    run: async (args, ctx) => {
      let drafted = null, added = null;
      if (args.add || args.edit || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (args.add) { const out = SubstituteParty.add(caseData, args.add); if (out.error) return ctx.fail(out.error); added = out.event; }
        if (args.edit) { const { id, ...f } = args.edit; const out = SubstituteParty.edit(caseData, id, f); if (out.error) return ctx.fail(out.error); }
        if (args.draft) { drafted = draftSubstitution(args.draft.id, args.draft.what || "motion"); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      const law = lawId();
      return { result: { events: SubstituteParty.state(caseData).events.map(e => ({ ...e, dueOn: SubstituteParty.dueOn(e, { law }) })), added, warnings: SubstituteParty.warnings(caseData, { law }), drafted,
        note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted: ${drafted.title}` : added ? `Recorded: ${added.party}` : "Checked substitution" } };
    }
  });
})();
