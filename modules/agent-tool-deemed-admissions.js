// Agent tool for requests for admission we missed, the same as the Missed requests for admission window (open-deemed-admissions.js).
(function () {
  AgentTools.register({
    name: "deemed_admissions",
    description: "Their requests for admission we didn't answer in time (they may be deemed admitted): lists them, saves the answers and the reasons, " +
      "and with draft: true writes the motion to withdraw the admissions with the answers attached, like the Missed requests for admission window. Nothing is filed or served.",
    parameters: { type: "object", properties: {
      answers: { type: "object", description: "Timeline index → the answer (Admitted. / Denied. / …)", additionalProperties: { type: "string" } },
      reason: { type: "string", description: "Why the answers were late" }, merits: { type: "string" }, prejudice: { type: "string" },
      draft: { type: "boolean" } } },
    edits: true,
    guide: "deemed_admissions finds their overdue requests for admission and drafts the motion to withdraw the deemed admissions; it files nothing.",
    run: async (args, ctx) => {
      const items = DeemedAdmissions.overdue(caseData);
      const view = () => ({ ok: true, rule: DeemedAdmissions.rule(caseData).withdraw, requests: items.map(it => ({ index: it.index, text: it.text, due: it.due, answer: DeemedAdmissions.state(caseData).answers[it.index] || "" })), missing: DeemedAdmissions.missing(caseData, items) });
      if (!args.answers && args.reason === undefined && args.merits === undefined && args.prejudice === undefined && !args.draft) return { result: view() };
      if (!items.length) return ctx.fail("None of their requests for admission are past due without an answer.");
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      DeemedAdmissions.save(caseData, args);
      if (args.draft) draftDeemedAdmissionsMotion();
      saveCaseState();
      return { result: { ...view(), drafted: !!args.draft }, step: { text: args.draft ? "Motion to withdraw deemed admissions" : "Saved answers to the missed requests" } };
    }
  });
})();
