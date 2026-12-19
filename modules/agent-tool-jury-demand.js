// Agent tool for the jury demand (#660): the same status, deadline, count split and drafts as the window.
(function () {
  AgentTools.register({
    name: "jury_demand",
    description: "Whether we have demanded a jury trial: the demand on record (complaint, answer or separate), the deadline after the last pleading, " +
      "which counts usually go to a jury (money) or the judge (injunction, equitable relief), and a draft demand, or a motion for a jury trial when late.",
    parameters: {
      type: "object",
      properties: {
        lastPleading: { type: "string", description: "Name of the last pleading, e.g. 'Answer'" },
        lastPleadingOn: { type: "string", description: "YYYY-MM-DD it was served" },
        byMail: { type: "boolean" },
        days: { type: "number", description: "Days the state's rule gives, outside federal court and Georgia" },
        filedOn: { type: "string", description: "YYYY-MM-DD a separate demand was filed" },
        draft: { type: "string", enum: ["demand", "motion"] },
        reason: { type: "string", description: "Why the demand is late, for the motion" }
      }
    },
    edits: true,
    subagents: true,
    guide: "To check or make a jury demand, or ask for a jury after missing the deadline, use jury_demand.",
    run: async (args, ctx) => {
      const l = docLawId();
      const fields = Object.fromEntries(["lastPleading", "lastPleadingOn", "byMail", "days", "filedOn"].filter(k => args[k] != null).map(k => [k, args[k]]));
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        JuryDemand.set(caseData, fields);
        saveCaseState();
      }
      const drafted = args.draft ? draftJuryDemand(args.draft, args.reason || "") : null;
      return { result: { onRecord: JuryDemand.onRecord(caseData), due: JuryDemand.dueOn(caseData, l), counts: JuryDemand.countTrial(caseData),
        missing: JuryDemand.missing(caseData, { law: l, allowsJury: jdAllowsJury() }), drafted, note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted ${drafted.title}` : "Checked the jury demand" } };
    }
  });
})();
