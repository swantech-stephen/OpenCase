// Agent tool for "We missed our answer" (#643): the same paths and drafts as Case → We missed our answer.
(function () {
  AgentTools.register({
    name: "draft_set_aside_default",
    description: "When our answer was filed late or not at all, or a default judgment was entered against us: whether we're in default, the ways to open " +
      "or set it aside with the time left on each, and what's still needed. Can record the day of default, judgment date, why the answer was late and " +
      "our defense, and draft the motion, sworn statement and proposed order.",
    parameters: {
      type: "object",
      properties: {
        defaultOn: { type: "string", description: "YYYY-MM-DD, the day of default (the day after the answer was due)" },
        judgmentOn: { type: "string", description: "YYYY-MM-DD, if a default judgment was entered" },
        why: { type: "string", description: "In the user's words, why the answer wasn't filed on time" },
        defense: { type: "string", description: "The facts of the user's defense on the merits" },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: false,
    guide: "When we missed our answer deadline or a default was entered against us, use draft_set_aside_default.",
    run: async (args, ctx) => {
      const fields = {};
      ["defaultOn", "judgmentOn", "why", "defense"].forEach(k => { if (args[k] != null && args[k] !== "") fields[k] = args[k]; });
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (Object.keys(fields).length) SetAsideDefault.set(caseData, fields);
        saveCaseState();
        if (typeof renderSetAsideDefault === "function") renderSetAsideDefault();
      }
      const law = docLawId();
      const paths = SetAsideDefault.paths(caseData, { law }).map(p => ({ id: p.id, label: p.label, rule: p.cite, due: p.due, daysLeft: p.daysLeft, open: p.open, what: p.text, stillNeeded: SetAsideDefault.missing(caseData, p.id, { law }) }));
      const drafted = args.draft ? draftSetAsideDefault() : [];
      const found = SetAsideDefault.detect(caseData);
      return {
        result: { detected: found, record: SetAsideDefault.state(caseData), paths, drafted, note: "Rules entered from memory; tell the user to check the rules for their court. Drafts only." },
        step: { text: drafted.length ? `Drafted ${drafted.join(", ")}` : `${paths.length} way${paths.length === 1 ? "" : "s"} to open the default` }
      };
    }
  });
})();
