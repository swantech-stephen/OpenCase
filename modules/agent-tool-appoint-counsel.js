// Agent tool for asking the court to appoint a volunteer lawyer (#710): same record, warnings and draft as the window.
(function () {
  AgentTools.register({
    name: "request_counsel",
    description: "Ask the court to appoint a volunteer lawyer (pro bono, 28 U.S.C. § 1915(e)(1)): what makes the case hard to handle alone, the lawyers and legal aid " +
      "programs contacted and their answers, places to try first, and the drafted motion for appointment of counsel.",
    parameters: {
      type: "object",
      properties: {
        reasons: { type: "array", items: { type: "string", enum: Object.keys(AppointCounsel.REASONS) } }, details: { type: "string" },
        addContacts: { type: "array", items: { type: "object", properties: { who: { type: "string" }, kind: { type: "string", enum: Object.keys(AppointCounsel.KINDS) }, on: { type: "string", description: "YYYY-MM-DD" },
          answer: { type: "string", enum: Object.keys(AppointCounsel.ANSWERS) } }, required: ["who"] } },
        filedOn: { type: "string", description: "YYYY-MM-DD" }, outcome: { type: "string", enum: Object.keys(AppointCounsel.OUTCOMES) }, draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "When someone can't find or afford a lawyer, use request_counsel: list places to try, record contacts, and draft the motion for appointment of counsel.",
    run: async (args, ctx) => {
      const A = AppointCounsel;
      const fields = Object.fromEntries(["reasons", "details", "filedOn", "outcome"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (Object.keys(fields).length || (args.addContacts || []).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        A.set(caseData, fields);
        for (const c of args.addContacts || []) { const out = A.addContact(caseData, c); if (out.error) return ctx.fail(out.error); }
        if (args.draft) drafted = draftCounselMotion();
        saveCaseState();
      }
      const o = lawPartyOpts();
      return { result: { ...A.state(caseData), placesToTry: A.places(o.law), warnings: A.warnings(caseData, o), drafted, note: "Drafts only; this is information, not legal advice." },
        step: { text: drafted ? "Drafted a motion for appointment of counsel" : "Checked the request for a volunteer lawyer" } };
    }
  });
})();
