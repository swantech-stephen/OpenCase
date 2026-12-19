// Agent tool for proceeding under a pseudonym (#712): same factors, name check and drafts as the window.
(function () {
  AgentTools.register({
    name: "pseudonym_motion",
    description: "Proceed anonymously as Jane Doe or John Doe in a sensitive case (sexual assault, medical or mental health, a minor, risk of retaliation): weigh the factors courts use, " +
      "find drafts that still show the real name and replace it, and draft the motion to proceed under a pseudonym with a sealed notice of true name.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Pseudonym, e.g. Jane Doe" }, trueName: { type: "string" },
        matters: { type: "array", items: { type: "string", enum: Object.keys(Pseudonym.MATTERS) } }, harm: { type: "string" },
        theyKnow: { type: "string", enum: Object.keys(Pseudonym.KNOWS) }, public: { type: "boolean", description: "The identity was already made public" },
        filedOn: { type: "string", description: "YYYY-MM-DD" }, outcome: { type: "string", enum: Object.keys(Pseudonym.OUTCOMES) },
        replaceInDrafts: { type: "boolean" }, draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "When a party needs to stay anonymous, use pseudonym_motion to weigh the factors, scrub the real name from drafts and draft the motion.",
    run: async (args, ctx) => {
      const P = Pseudonym;
      const fields = Object.fromEntries(["name", "trueName", "matters", "harm", "theyKnow", "public", "filedOn", "outcome"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null, replaced = null;
      if (Object.keys(fields).length || args.replaceInDrafts || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        P.set(caseData, fields);
        if (args.replaceInDrafts) replaced = P.replaceInDrafts(caseData);
        if (args.draft) drafted = draftPseudonymMotion();
        saveCaseState();
      }
      const { trueName, ...rest } = P.state(caseData);
      return { result: { ...rest, trueNameSet: !!trueName, factors: P.weigh(caseData), draftsWithTrueName: P.mentions(caseData), replaced, warnings: P.warnings(caseData, lawPartyOpts()), drafted,
        note: "Drafts only; this is information, not legal advice." },
        step: { text: drafted ? "Drafted a motion to proceed under a pseudonym" : replaced != null ? `Replaced the true name ${replaced} times in drafts` : "Checked the pseudonym request" } };
    }
  });
})();
