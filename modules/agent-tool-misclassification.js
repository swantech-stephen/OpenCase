// Agent tool for a worker paid as an independent contractor (1099) who may be an employee, the same as
// Misclassified as a contractor in the menu (#913)
(function () {
  AgentTools.register({
    name: "misclassification",
    description: "I'm paid on a 1099 as an independent contractor (gig worker, driver, freelancer) but the company treats me like an employee: misclassified. " +
      "Records the company and the work, answers the questions agencies ask about control, money and the relationship, records pay periods with hours and expenses (shows pay per hour against minimum wage and hours over 40), " +
      "and drafts a summary for the state labor agency or US Department of Labor and a worksheet for IRS Form SS-8.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ company, address, role, state, startedOn, endedOn, contract, ss8SentOn, claimFiledOn, notes }" },
      answers: { type: "object", description: "{ questionKey: \"yes\" | \"no\" }; keys: " + Misclassification.FACTORS.map(f => f.key).join(", ") },
      add_pay: { type: "array", items: { type: "object" }, description: "[{ from: YYYY-MM-DD, to: YYYY-MM-DD, paid (dollars), hours, expenses (dollars) }]" },
      remove: { type: "string", description: "id of a pay period" },
      draft: { type: "string", enum: ["agency", "ss8"] } } },
    edits: true,
    guide: "misclassification handles a worker paid as a 1099 contractor who may be an employee: the status questions, pay per hour and drafts.",
    run: async (args, ctx) => {
      const M = Misclassification, steps = [];
      if (args.set || args.answers || args.add_pay || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = M.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the work details"); }
      if (args.answers) { const r = M.answer(caseData, args.answers); if (r.error) return ctx.fail(r.error); steps.push(`Answered ${Object.keys(args.answers).length} question${Object.keys(args.answers).length === 1 ? "" : "s"}`); }
      for (const x of Array.isArray(args.add_pay) ? args.add_pay : []) { const f = { ...(x || {}) }; ["paid", "hours", "expenses"].forEach(k => { if (typeof f[k] === "number") f[k] = String(f[k]); }); const r = M.addPay(caseData, f); if (r.error) return ctx.fail(r.error); }
      if (args.add_pay?.length) steps.push(`Added ${args.add_pay.length} pay period${args.add_pay.length === 1 ? "" : "s"}`);
      if (args.remove) { const r = M.removePay(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed a pay period"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftMisclassificationDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: M.read(caseData), lean: M.lean(caseData), pay: M.payCheck(caseData), dates: M.dates(caseData), warnings: M.warnings(caseData), drafted, note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
