// Agent tool for a constitutional challenge notice (#699): the same detection, warnings and notice as the window.
(function () {
  AgentTools.register({
    name: "constitutional_notice",
    description: "When a brief, motion or pleading argues a statute or ordinance is unconstitutional: finds drafts that attack a law, records the statute, " +
      "whether the challenge is facial or as applied, the notice filing, service on the attorney general and the court's certification (Rule 5.1, 28 U.S.C. § 2403), " +
      "warns when notice is missing, and drafts the notice of constitutional question.",
    parameters: {
      type: "object",
      properties: {
        statute: { type: "string", description: "The statute or ordinance with its section, e.g. O.C.G.A. § 16-11-37" },
        level: { type: "string", enum: Object.keys(ConstitutionalNotice.LEVELS) }, challenge: { type: "string", enum: Object.keys(ConstitutionalNotice.CHALLENGES) },
        paper: { type: "string", description: "The brief or pleading that raises it" }, govParty: { type: "string", enum: Object.keys(ConstitutionalNotice.GOV) },
        filedOn: { type: "string", description: "YYYY-MM-DD the notice was filed" }, servedOn: { type: "string", description: "YYYY-MM-DD the attorney general was served" },
        certifiedOn: { type: "string", description: "YYYY-MM-DD the court certified the challenge" }, draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "When a filing argues a law is unconstitutional, use constitutional_notice so the attorney general gets notice.",
    run: async (args, ctx) => {
      const fields = Object.fromEntries(["statute", "level", "challenge", "paper", "govParty", "filedOn", "servedOn", "certifiedOn"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (Object.keys(fields).length) ConstitutionalNotice.set(caseData, fields);
        if (args.draft) { drafted = draftConstitutionalNotice(); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      return { result: { ...ConstitutionalNotice.state(caseData), found: ConstitutionalNotice.detect(caseData), warnings: ConstitutionalNotice.warnings(caseData, lawPartyOpts()), drafted,
        note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? "Drafted the notice of constitutional question" : "Checked the constitutional challenge" } };
    }
  });
})();
