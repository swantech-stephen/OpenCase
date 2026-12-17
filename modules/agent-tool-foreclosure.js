// Agent tool for mortgage foreclosure (#852), the same as Mortgage foreclosure in the menu
(function () {
  AgentTools.register({
    name: "foreclosure",
    description: "Mortgage foreclosure: behind on my mortgage or house payments, got a foreclosure notice or a sale date, applying for a loan modification, forbearance or repayment plan, the servicer denied my modification, or made an error. Tracks the servicer, missed payments, notice and sale date; counts the federal servicing dates (no first filing until 120 days late, a complete application more than 37 days before the sale stops it, 5-business-day acknowledgment, 30-day decision, 14-day appeal); tracks notices of error and requests for information; drafts an application cover letter, a notice of error, a request for information and an appeal.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ state: GA|FL|TX|CA|NC|US, servicer, loanNumber, address, monthlyPayment (dollars), amountBehind (dollars), firstMissedOn, noticeOn, saleOn, servedOn, applicationSentOn, ackOn, applicationCompleteOn, decision: pending|offered|denied, decisionOn, appealedOn, counselorOn, notes }" },
      add_letters: { type: "array", items: { type: "object" }, description: "[{ kind: error|info, about, sentOn, answeredOn }]" },
      draft: { type: "string", enum: ["application", "error", "info", "appeal"], description: "Draft the application cover letter, a notice of error, a request for information or the denial appeal" } } },
    edits: true,
    guide: "foreclosure handles a home mortgage foreclosure: sale dates, applications for help and servicer letters.",
    run: async (args, ctx) => {
      const F = Foreclosure, steps = [];
      if (args.set || args.add_letters || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const s = { ...args.set }; ["monthlyPayment", "amountBehind"].forEach(k => { if (typeof s[k] === "number") s[k] = String(s[k]); });
        const r = F.set(caseData, s); if (r.error) return ctx.fail(r.error); steps.push("Updated the foreclosure record");
      }
      for (const l of args.add_letters || []) { const r = F.addLetter(caseData, l); if (r.error) return ctx.fail(r.error); }
      if (args.add_letters?.length) steps.push(`Added ${args.add_letters.length} letter${args.add_letters.length === 1 ? "" : "s"}`);
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftForeclosureDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: F.read(caseData), dates: F.dates(caseData), warnings: F.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
