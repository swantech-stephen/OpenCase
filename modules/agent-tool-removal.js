// Agent tool for removal and remand (#658): the same check, dates and drafts as the window.
(function () {
  AgentTools.register({
    name: "check_removal",
    description: "Federal court: whether a state case could be removed (federal question, diversity of citizenship and the amount in controversy, " +
      "the forum-defendant rule), the 30-day deadlines to remove and to move to remand, the grounds for remand, and a draft motion to remand. Can switch the case to federal court after removal, or back after remand.",
    parameters: {
      type: "object",
      properties: {
        servedOn: { type: "string", description: "YYYY-MM-DD" }, removedOn: { type: "string", description: "YYYY-MM-DD the notice of removal was filed" },
        removedBy: { type: "string" }, forumState: { type: "string", description: "State where it was filed, e.g. GA" },
        plaintiffStates: { type: "string", description: "Comma-separated states" }, defendantStates: { type: "string", description: "Comma-separated states" },
        amount: { type: "number" }, consented: { type: "boolean", description: "Did every served defendant join the removal?" },
        draft: { type: "boolean", description: "Draft the motion to remand and proposed order" },
        grounds: { type: "array", items: { type: "string", enum: ["late", "consent", "forum", "jurisdiction"] } },
        switchCourt: { type: "string", enum: ["federal", "state"], description: "After removal or remand, switch the case's court" },
        district: { type: "string", description: "Federal district, with switchCourt federal" }
      }
    },
    edits: true,
    subagents: true,
    guide: "For removal to federal court or a motion to remand, use check_removal.",
    run: async (args, ctx) => {
      const keys = ["servedOn", "removedOn", "removedBy", "forumState", "plaintiffStates", "defendantStates", "amount", "consented"];
      const fields = Object.fromEntries(keys.filter(k => args[k] != null).map(k => [k, args[k]]));
      const changes = Object.keys(fields).length || args.draft || args.switchCourt;
      if (changes) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (Object.keys(fields).length) Removal.set(caseData, fields);
      let switched = null, drafted = null;
      if (args.switchCourt) {
        const out = args.switchCourt === "federal" ? Removal.switchToFederal(caseData, { district: args.district || "" }) : Removal.switchBack(caseData);
        if (out.error) return ctx.fail(out.error);
        switched = args.switchCourt;
      }
      if (args.draft) { drafted = draftRemandMotion(args.grounds || null); if (drafted.error) return ctx.fail(drafted.error); }
      if (changes) saveCaseState();
      const a = Removal.assess(caseData);
      return { result: { removable: a.removable, basis: a.basis, notes: a.notes, removeBy: Removal.removeBy(caseData), remandBy: Removal.remandBy(caseData),
        remandGrounds: Removal.remandGrounds(caseData), missing: Removal.missing(caseData), switched, drafted,
        note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? "Drafted the motion to remand" : switched ? `Switched the case to ${switched} court` : a.removable ? "Looks removable" : "Checked removal" } };
    }
  });
})();
