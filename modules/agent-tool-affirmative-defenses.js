// Agent tools for Their affirmative defenses (#614): the same review, discovery and motion as the window's buttons.
(function () {
  AgentTools.register({
    name: "review_affirmative_defenses",
    rules: ["US", "GA"],
    description: "Reads the affirmative defenses in their Answer: for each, its words and page, what it needs, the facts pled behind it, and flags for defenses with no facts, ones that aren't defenses (reservation of rights, failure to state a claim) and ones that don't fit the claims. Read-only.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "review_affirmative_defenses lists their affirmative defenses with the facts behind each and what's weak about them.",
    run: async (args, ctx) => {
      const r = reviewAffirmativeDefenses();
      if (r.error && !r.defenses.length) return ctx.fail ? ctx.fail(r.error) : { error: r.error };
      return {
        result: { flagged: r.flagged, defenses: r.defenses.map(d => ({ n: d.n, heading: d.heading, kind: d.kindName, page: `Answer, Pg ${d.page}`, text: d.text.slice(0, 500), needs: d.elements, factsPled: d.facts, flags: d.flags.map(f => f.text) })) },
        step: { text: `Read ${r.defenses.length} affirmative defenses; ${r.flagged} flagged` }
      };
    }
  });
  AgentTools.register({
    name: "act_on_affirmative_defense",
    rules: ["US", "GA"],
    description: "Acts on their affirmative defenses: 'discovery' adds an interrogatory and a document request asking for the facts behind one defense (by its n from review_affirmative_defenses); 'motion' drafts a motion to strike the flagged defenses (or the ones listed). Nothing is served or filed.",
    parameters: { type: "object", properties: {
      action: { type: "string", enum: ["discovery", "motion"] },
      n: { type: "integer", description: "The defense's number, for discovery." },
      defenses: { type: "array", items: { type: "integer" }, description: "For motion: the defenses to include (default: every flagged one)." } }, required: ["action"] },
    edits: true,
    guide: "act_on_affirmative_defense adds contention discovery about a defense or drafts a motion to strike; it serves and files nothing.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.action === "discovery") {
        const out = addDefenseDiscovery(args.n);
        return out.error ? ctx.fail(out.error) : { result: { ok: true, added: out.added, skipped: out.skipped }, step: { text: `Added discovery about defense ${args.n}` } };
      }
      const out = draftDefenseMotion(args.defenses);
      return out.error ? ctx.fail(out.error) : { result: { ok: true, draft: out.draft.title, defenses: out.count }, step: { text: `Drafted ${out.draft.title}` } };
    }
  });
})();
