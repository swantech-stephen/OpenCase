// Agent tool for identity theft recovery (#812), the same as Identity theft in the menu
(function () {
  AgentTools.register({
    name: "identity_theft",
    description: "Identity theft recovery: accounts or charges someone opened or made in your name. Track the steps (FTC identity theft report, police report, fraud alert, credit freeze), the dates at Equifax, Experian and TransUnion, each fraudulent account and its dispute, and draft block requests to the credit bureaus, disputes to the companies and requests for the application records the thief used.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ name, address, discoveredOn, ftcReportOn, ftcReportNumber, policeReportOn, policeReportNumber, policeAgency }" },
      bureau: { type: "object", description: "{ bureau: equifax|experian|transunion, alertOn, freezeOn, reportRequestedOn, blockSentOn }" },
      add_account: { type: "object", description: "{ company, companyAddress, account, amount, kind: new-account|existing-account|loan|utility|benefits|other, foundOn, disputedOn, recordsRequestedOn }" },
      update_account: { type: "object", description: "{ id, status: found|disputed|closed|removed, disputedOn, answeredOn, recordsRequestedOn, ... }" },
      letter: { type: "string", enum: ["block", "dispute", "records"], description: "Draft a block request to a bureau, a dispute to a company, or a request for application records" },
      target: { type: "string", description: "For block: equifax, experian or transunion. For dispute or records: the account id (F1, F2…)" } } },
    edits: true,
    guide: "identity_theft tracks identity theft recovery steps and fraudulent accounts and drafts bureau blocks and company disputes.",
    run: async (args, ctx) => {
      const I = IdentityTheft, steps = [];
      if (args.set || args.bureau || args.add_account || args.update_account || args.letter) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = I.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the details"); }
      if (args.bureau) { const { bureau, ...f } = args.bureau; const r = I.setBureau(caseData, bureau, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${I.BUREAUS[bureau].name}`); }
      if (args.add_account) { const r = I.addAccount(caseData, args.add_account); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.account.company} (${r.account.id})`); }
      if (args.update_account) { const { id, ...f } = args.update_account; const r = I.updateAccount(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.account.company}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.letter) { const r = draftIdentityLetter(args.letter, args.target); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { theft: I.read(caseData), steps: I.steps(caseData), totals: I.totals(caseData), warnings: I.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
