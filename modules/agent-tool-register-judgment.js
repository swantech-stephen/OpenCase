// Agent tool for registering a judgment in another court (#727): same fields, checklist, dates, warnings and drafts as the window.
(function () {
  AgentTools.register({
    name: "register_judgment",
    description: "Register a money judgment in another court so it can be collected where the debtor's property is: a federal judgment in another district (28 U.S.C. 1963) " +
      "or a judgment from another state (Uniform Enforcement of Foreign Judgments Act). Use when the debtor moved to another state or has property or wages there and you won: make the judgment count there so you can garnish or levy. Checklist, dates (appeal time, waiting period), and drafts the affidavit and notice of filing or the federal request.",
    parameters: {
      type: "object",
      properties: {
        route: { type: "string", enum: Object.keys(RegisterJudgment.ROUTES) },
        into: { type: "string", description: "Court where it will be registered" }, intoLaw: { type: "string", description: "GA, or blank for another state" },
        fromCourt: { type: "string" }, fromCase: { type: "string" }, enteredOn: { type: "string", description: "YYYY-MM-DD" }, amount: { type: "string" },
        appealPending: { type: "boolean" }, orderedOn: { type: "string" }, debtorName: { type: "string" }, debtorAddress: { type: "string" },
        creditorName: { type: "string" }, creditorAddress: { type: "string" }, filedOn: { type: "string" }, noticeOn: { type: "string" }, waitDays: { type: "number" },
        outcome: { type: "string", enum: Object.keys(RegisterJudgment.OUTCOMES) },
        done: { type: "array", items: { type: "string", enum: RegisterJudgment.CHECKS.map(c => c.id) }, description: "Checklist items to mark done" },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "To collect a judgment where the debtor lives in another state or district, use register_judgment for the checklist, dates and the affidavit or request.",
    run: async (args, ctx) => {
      const R = RegisterJudgment, keys = ["route", "into", "intoLaw", "fromCourt", "fromCase", "enteredOn", "amount", "appealPending", "orderedOn", "debtorName", "debtorAddress", "creditorName", "creditorAddress", "filedOn", "noticeOn", "waitDays", "outcome"];
      const fields = Object.fromEntries(keys.filter(k => args[k] != null).map(k => [k, args[k]]));
      const done = Array.isArray(args.done) ? args.done : [];
      let drafted = null;
      if (Object.keys(fields).length || done.length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        R.set(caseData, { ...fields, checks: Object.fromEntries(done.map(k => [k, true])) });
        if (args.draft) drafted = draftRegisterJudgment();
        saveCaseState();
      }
      return { result: { ...R.state(caseData), rule: R.rule(R.state(caseData)), dates: R.dates(caseData), checklist: R.checklist(caseData), warnings: R.warnings(caseData), drafted,
        note: "Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted: ${drafted.title}` : "Checked registering the judgment" } };
    }
  });
})();
