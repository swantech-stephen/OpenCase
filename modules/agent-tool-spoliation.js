// Agent tools for spoliation (#521), the same as the Lost evidence window
(function () {
  AgentTools.register({
    name: "spoliation_status",
    rules: ["US", "GA"],
    description: "Lists each item the other side was asked to preserve (from sent preservation letters), whether it was produced, kept, never produced or reported lost (destroyed, deleted), the dates of notice and loss, and what a spoliation motion still needs.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "spoliation_status shows lost or missing evidence they were asked to keep.",
    run: async () => {
      const law = spoliationLaw();
      return { result: { law: Spoliation.lawOf(law).cite, items: Spoliation.items(caseData).map(i => ({ key: i.key, item: i.item, recipient: i.recipient, sentOn: i.sentOn, state: i.state, lostOn: i.lostOn, how: i.how, source: i.source, prejudice: i.prejudice })), gaps: Spoliation.gaps(caseData, law) } };
    }
  });
  AgentTools.register({
    name: "mark_spoliation_item",
    rules: ["US", "GA"],
    description: "Records what happened to an item from a preservation letter: produced, kept, never produced (missing) or lost (destroyed, deleted, recorded over), with the date lost, how, where that is shown, and what it would have shown.",
    parameters: { type: "object", properties: {
      key: { type: "string", description: "Item key from spoliation_status, e.g. PL1#0" },
      state: { type: "string", enum: Object.keys(Spoliation.STATES) }, lostOn: { type: "string" }, how: { type: "string" },
      source: { type: "string" }, prejudice: { type: "string" } }, required: ["key"] },
    edits: true,
    guide: "mark_spoliation_item records whether preserved evidence was produced or lost.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const { key, ...fields } = args;
      const out = markSpoliationItem(key, fields);
      return out.error ? ctx.fail(out.error) : { result: { ok: true, item: out.item.item, state: out.item.state } };
    }
  });
  AgentTools.register({
    name: "draft_spoliation_motion",
    rules: ["US", "GA"],
    description: "Drafts a motion for spoliation sanctions (lost or destroyed evidence they were asked to keep) or a proposed adverse-inference jury instruction, citing the preservation letter for notice. Nothing is filed.",
    parameters: { type: "object", properties: {
      kind: { type: "string", enum: ["motion", "instruction"] },
      remedies: { type: "array", items: { type: "string", enum: Object.keys(Spoliation.REMEDIES) } },
      intent: { type: "string", description: "What shows they meant to get rid of it, if anything" } } },
    edits: true,
    subagents: false,
    guide: "draft_spoliation_motion drafts the spoliation motion or jury instruction; it files nothing.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const out = draftSpoliationMotion(args);
      return out.error ? ctx.fail(out.error) : { result: { ok: true, draft: out.draft.title, gaps: out.gaps }, step: { text: `Drafted ${out.draft.title}` } };
    }
  });
})();
