// Agent tools for the trial brief (#533), the same as the Trial brief window
(function () {
  AgentTools.register({
    name: "trial_brief",
    description: "Trial brief or pretrial brief: what it would be built from (claims and the proof of each element, witnesses, trial exhibits, stipulations, motions in limine, jury instructions, damages) and the gaps to fix before filing. Read only.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "trial_brief shows what the trial brief is built from and its gaps.",
    run: async () => {
      const data = TrialBrief.gather(caseData);
      return { result: { ...data, written: TrialBrief.state(caseData), gaps: TrialBrief.gaps(caseData, data), check: TrialBrief.CHECK } };
    }
  });
  AgentTools.register({
    name: "draft_trial_brief",
    description: "Save the parts of the trial brief only the person can write (theory of the case, issues of law, the relief asked for), and draft the trial brief from the record.",
    parameters: { type: "object", properties: {
      theory: { type: "string", description: "The theory of the case, in the person's words" },
      issuesOfLaw: { type: "string" }, relief: { type: "string" },
      draft: { type: "boolean", description: "Draft the brief now" } } },
    edits: true,
    guide: "draft_trial_brief saves the theory, issues of law and relief, and drafts the trial brief.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const fields = {};
      ["theory", "issuesOfLaw", "relief"].forEach(k => { if (typeof args[k] === "string") fields[k] = args[k]; });
      if (Object.keys(fields).length) setTrialBrief(fields);
      if (!args.draft) return { result: { saved: Object.keys(fields) }, step: { text: "Saved the trial brief notes" } };
      const r = draftTrialBrief();
      return { result: { drafted: r.draft.title, gaps: r.gaps }, step: { text: "Drafted the trial brief" } };
    }
  });
})();
