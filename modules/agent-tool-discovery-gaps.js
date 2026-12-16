// Agent tool for discovery from the gaps (#576): suggest requests aimed at the elements nothing proves yet,
// the same as the Discovery from the gaps window, and add them when told to.
(function () {
  AgentTools.register({
    name: "suggest_discovery_for_gaps",
    description: "Discovery from the gaps: finds the elements of my claims that nothing proves yet (proof chart gaps) and suggests requests for admission, interrogatories and document requests aimed at each, within the court's limits on how many I can serve. Suggestions wait for me to add them unless accept is true.",
    parameters: { type: "object", properties: {
      use_ai: { type: "boolean", description: "Word the requests from the case's facts with AI (default); false uses plain templates" },
      elements: { type: "array", items: { type: "string" }, description: "Only these elements, as 'Count 1 element 2' (default: every gap)" },
      accept: { type: "boolean", description: "Add the new suggestions to our discovery now, linked to their elements" } } },
    edits: true,
    guide: "suggest_discovery_for_gaps drafts discovery aimed at unproven elements; it respects the court's limits.",
    run: async (args, ctx) => {
      const all = DiscoveryGaps.gaps(caseData);
      const want = Array.isArray(args.elements) && args.elements.length ? args.elements.map(r => String(r).trim().toLowerCase()) : null;
      const ids = want ? all.filter(g => want.includes(g.ref.toLowerCase())).map(g => g.id) : null;
      if (want && !ids.length) return ctx.fail(`No gap named ${args.elements.join(", ")}. Gaps: ${all.map(g => g.ref).join(", ") || "none"}.`);
      if (!all.length) return { result: { ok: true, gaps: [], note: "Every element has proof or is already asked about." }, step: "No gaps to ask about" };
      if (args.accept) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      let added;
      if (args.use_ai === false) added = suggestGapDiscovery(ids);
      else {
        const r = await suggestGapDiscoveryAI(ids, { outside: ctx.inPool });
        if (r.error) return ctx.fail(r.error);
        added = r.added;
      }
      const accepted = [], refused = [];
      if (args.accept) added.forEach(s => { const out = acceptGapDiscovery(s.id); (out.error ? refused : accepted).push(out.error ? `${s.ref}: ${out.error}` : `${s.ref} ${s.kind}`); });
      return {
        result: { ok: true, limits: DiscoveryGaps.limits(caseData), gaps: all.map(({ ref, text, status, asked }) => ({ ref, text, status, asked })),
          suggestions: added.map(({ ref, kind, text, why }) => ({ element: ref, kind, text, why })), accepted, refused },
        step: args.accept ? `Added ${accepted.length} requests for the gaps` : `Suggested ${added.length} requests for ${(ids || all).length} gaps`
      };
    }
  });
})();
