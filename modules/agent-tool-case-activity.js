// Agent tool for keeping the case moving (#672): the same status, warnings, next steps and drafts as the window.
(function () {
  AgentTools.register({
    name: "case_activity",
    description: "Is the case going stale? The last written order and last activity, the five-year automatic dismissal in Georgia and dismissal " +
      "for want of prosecution, next steps to keep it moving, a status report, and after a dismissal the renewal deadline and a renewed complaint.",
    parameters: {
      type: "object",
      properties: {
        dismissedOn: { type: "string", description: "YYYY-MM-DD the case was dismissed" },
        withPrejudice: { type: "boolean" }, limitationsEnd: { type: "string", description: "YYYY-MM-DD" },
        draft: { type: "string", enum: ["status", "renewal"] }, plans: { type: "string", description: "What we plan to do next, for the status report" }
      }
    },
    edits: true,
    subagents: true,
    guide: "For an inactive case, dismissal for want of prosecution or renewing a dismissed case, use case_activity.",
    run: async (args, ctx) => {
      const fields = Object.fromEntries(["dismissedOn", "withPrejudice", "limitationsEnd"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (Object.keys(fields).length) CaseActivity.set(caseData, fields);
        if (args.draft) { drafted = draftCaseActivity(args.draft, args.plans || ""); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      const st = CaseActivity.status(caseData, { law: lawId() });
      return { result: { filedOn: st.filedOn, lastOrder: st.lastOrder, lastActivity: st.lastActivity, quietFor: st.quietFor, dormantOn: st.dormantOn,
        renewalBy: st.renewalBy, warnings: st.warnings, nextSteps: CaseActivity.nextSteps(caseData).map(n => n.text), drafted,
        note: "Check your court's rules. This is information, not legal advice." },
        step: { text: drafted ? `Drafted the ${drafted.title.toLowerCase()}` : st.warnings.length ? `${st.warnings.length} warning${st.warnings.length === 1 ? "" : "s"} about inactivity` : "The case is active" } };
    }
  });
})();
