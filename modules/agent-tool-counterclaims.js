// Agent tools for counterclaims (#578): possible claims of our own when we are the defendant, and adding one as a
// Count, the same as the Counterclaims window.
(function () {
  AgentTools.register({
    name: "suggest_counterclaims",
    description: "Counterclaims: when I'm the defendant, finds claims of my own I might bring back against the plaintiff (or a third party) from the facts in my chronology, with each claim's usual elements and supporting fact numbers, and says whether counterclaims must be raised with the answer here (the compulsory counterclaim rule) and when.",
    parameters: { type: "object", properties: { use_ai: { type: "boolean", description: "Read the facts with AI (default); false matches words only" } } },
    edits: false,
    guide: "suggest_counterclaims lists possible counterclaims and the rule on raising them with the answer; possibilities, not advice.",
    run: async (args, ctx) => {
      if (!Counterclaims.weDefend(caseData)) return ctx.fail("Counterclaims are for the defendant's side; this case has us as the plaintiff.");
      let claims = Counterclaims.candidates(caseData);
      if (args.use_ai !== false) {
        const r = await suggestCounterclaimsAI({ outside: ctx.inPool });
        if (!r.error) claims = [...r.claims, ...claims.filter(c => !r.claims.some(a => a.title.toLowerCase() === c.title.toLowerCase()))];
      }
      const t = Counterclaims.timing(caseData);
      return { result: { ok: true, timing: { due: t.due, note: t.note, rule: t.cite, thirdParty: t.thirdParty, source: t.source },
        ours: Counterclaims.ours(caseData).map(c => c.title), possible: claims.map(({ title, against, elements, facts, why }) => ({ title, against, elements, facts, why })) },
        step: `Found ${claims.length} possible counterclaims` };
    }
  });

  AgentTools.register({
    name: "add_counterclaim",
    description: "Adds a counterclaim to the case's Counts as ours (the defendant's), with its elements on the case board and the supporting facts linked as suggestions, like Add as counterclaim in the Counterclaims window.",
    parameters: { type: "object", properties: {
      title: { type: "string", description: "The claim, such as 'Breach of Contract' or 'Conversion'" },
      against: { type: "string", description: "Who it's against (default Plaintiff)" },
      elements: { type: "array", items: { type: "string" }, description: "What it needs proven (default: the usual elements)" },
      facts: { type: "array", items: { type: "number" }, description: "Chronology fact numbers that support it" } }, required: ["title"] },
    edits: true,
    guide: "add_counterclaim adds one of our claims as a Count; only add what the user chose or asked for.",
    run: async (args, ctx) => {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const out = addCounterclaim({ title: args.title, against: args.against, elements: args.elements, facts: args.facts });
      if (out.error) return ctx.fail(out.error);
      return { result: { ok: true, count: out.count.title, elements: out.elements }, step: `Added ${out.count.title}` };
    }
  });
})();
