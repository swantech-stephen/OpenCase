// Agent tool for writs of mandamus and prohibition (#696): the same record, warnings and drafts as the window.
(function () {
  AgentTools.register({
    name: "writ_petition",
    description: "When a judge won't rule on a motion for months, a clerk won't file, a public official won't do a required act, or a court acts without power: " +
      "records the dates and whether an appeal is possible, explains mandamus and prohibition and where to file, and drafts a polite request for a ruling or the writ petition.",
    parameters: {
      type: "object",
      properties: {
        problem: { type: "string", enum: Object.keys(WritPetition.PROBLEMS) }, what: { type: "string", description: "The motion waiting, or the act refused" },
        pendingSince: { type: "string", description: "YYYY-MM-DD the motion was filed or the act requested" }, requestedOn: { type: "string", description: "YYYY-MM-DD a ruling was requested" },
        appeal: { type: "string", enum: Object.keys(WritPetition.APPEAL) }, filedOn: { type: "string", description: "YYYY-MM-DD the petition was filed" },
        draft: { type: "string", enum: ["", "request", "petition"] }
      }
    },
    edits: true,
    subagents: true,
    guide: "When the court or an official won't act, use writ_petition; suggest a request for a ruling before mandamus.",
    run: async (args, ctx) => {
      const fields = Object.fromEntries(["problem", "what", "pendingSince", "requestedOn", "appeal", "filedOn"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (Object.keys(fields).length) WritPetition.set(caseData, fields);
        if (args.draft) drafted = draftWrit(args.draft);
        saveCaseState();
      }
      const o = lawPartyOpts();
      return { result: { ...WritPetition.state(caseData), writ: WritPetition.kind(WritPetition.state(caseData)), forum: WritPetition.forum(caseData, o), warnings: WritPetition.warnings(caseData, o), drafted,
        note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted the ${drafted.title.toLowerCase()}` : "Checked the writ" } };
    }
  });
})();
