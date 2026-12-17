// Agent tool for getting out of a timeshare, the same as Getting out of a timeshare in the menu (#968)
(function () {
  AgentTools.register({
    name: "timeshare",
    description: "Get out of a timeshare or vacation club after the cancellation period: maintenance fees, the resort's deed-back or exit program, a hardship release, promises made at the sales presentation, and timeshare exit companies that took money and did nothing. " +
      "Logs what was promised and each request to the resort, and drafts a deed-back request, a state attorney general complaint and a refund demand to an exit company. (Cancelling within days of signing: use cooling_off.)",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ resort, contractNo, signedOn, state, price (dollars), financed (boolean), loanBalance (dollars), yearlyFees (dollars), feesCurrent (boolean), exitCompany, exitPaid (dollars), exitPaidOn, exitByCard (boolean), notes }" },
      add_promise: { type: "object", description: "{ said, by }: something said at the sales presentation" },
      add_request: { type: "object", description: "{ what: deedback|hardship|fees|records|other, sentOn }" },
      answer_request: { type: "object", description: "{ id: R1, answer, answeredOn }" },
      draft: { type: "string", enum: ["deedback", "complaint", "exit"] } } },
    edits: true,
    guide: "timeshare tracks getting out of a timeshare (fees, deed-back requests, sales promises, exit companies) and drafts the letters.",
    run: async (args, ctx) => {
      const T = Timeshare, steps = [];
      if (args.set || args.add_promise || args.add_request || args.answer_request || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = T.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the timeshare"); }
      if (args.add_promise) { const r = T.addPromise(caseData, args.add_promise); if (r.error) return ctx.fail(r.error); steps.push(`Logged promise ${r.promise.id}`); }
      if (args.add_request) { const r = T.addRequest(caseData, args.add_request); if (r.error) return ctx.fail(r.error); steps.push(`Logged request ${r.request.id}`); }
      if (args.answer_request) { const r = T.updateRequest(caseData, args.answer_request.id, args.answer_request); if (r.error) return ctx.fail(r.error); steps.push(`Recorded the answer to ${r.request.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftTimeshareDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: T.read(caseData), analysis: T.analysis(caseData), warnings: T.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
