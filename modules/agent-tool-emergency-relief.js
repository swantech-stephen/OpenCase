// Agent tool for "Ask the court to stop something now" (#642): the same factors and drafts as the window.
(function () {
  AgentTools.register({
    name: "draft_emergency_motion",
    rules: ["US", "GA"],
    description: "When harm is happening now (locked out, money or assets being moved, records being destroyed, harassment): a motion for a temporary " +
      "restraining order (TRO) or preliminary injunction. Shows the four factors from the case (likely to win, irreparable harm, balance of hardships, " +
      "public interest), the facts that look like ongoing harm, what's missing, and drafts the motion, declaration, notice certification and proposed order.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["tro", "pi"], description: "tro = temporary restraining order, pi = preliminary injunction" },
        stop: { type: "string", description: "What the court should order the other side to stop or do" },
        harm: { type: "string", description: "In the user's words, the harm happening now and why money later won't fix it" },
        harmFacts: { type: "array", items: { type: "number" }, description: "Chronology indexes (from harmCandidates) that show the harm" },
        balance: { type: "string" },
        publicInterest: { type: "string" },
        withoutNotice: { type: "boolean" },
        noticeEfforts: { type: "string" },
        whyNoNotice: { type: "string" },
        bond: { type: "string" },
        hearingOn: { type: "string", description: "YYYY-MM-DD" },
        enteredOn: { type: "string", description: "YYYY-MM-DD, when a TRO was entered" },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "When harm is happening now and the user needs the court to stop it (TRO or injunction), use draft_emergency_motion.",
    run: async (args, ctx) => {
      const keys = ["kind", "stop", "harm", "harmFacts", "balance", "publicInterest", "withoutNotice", "noticeEfforts", "whyNoNotice", "bond", "hearingOn", "enteredOn"];
      const fields = {};
      keys.forEach(k => { if (args[k] != null && args[k] !== "") fields[k] = args[k]; });
      let drafted = [];
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (Object.keys(fields).length) EmergencyRelief.set(caseData, fields);
        saveCaseState();
        if (args.draft) drafted = draftEmergencyRelief();
        if (typeof renderEmergencyRelief === "function") renderEmergencyRelief();
      }
      const law = lawGaUs();
      return {
        result: {
          record: EmergencyRelief.state(caseData), factors: EmergencyRelief.factors(caseData),
          harmCandidates: EmergencyRelief.harmCandidates(caseData).slice(0, 30), missing: EmergencyRelief.missing(caseData),
          expiresOn: EmergencyRelief.expiresOn(caseData, { law }), drafted,
          note: "Rules entered from memory; tell the user to check the rules for their court. Drafts only."
        },
        step: { text: drafted.length ? `Drafted ${drafted.join(", ")}` : `${EmergencyRelief.missing(caseData).length} thing(s) still needed for the emergency motion` }
      };
    }
  });
})();
