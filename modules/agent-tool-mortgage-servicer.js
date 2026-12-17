// Agent tool for mortgage servicer errors, the same as Mortgage servicer errors in the menu (#978)
(function () {
  AgentTools.register({
    name: "mortgage_servicer",
    description: "Mortgage company or servicer problems: a payment not credited or misapplied, wrong late fees, escrow mistakes, force-placed insurance, no payoff statement, errors after a loan transfer or during a modification. " +
      "Records the errors, a notice of error or request for information (RESPA, sometimes called a qualified written request) with the servicer's 5- and 30-business-day deadlines, and drafts the letters and a CFPB complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ servicer, servicerAddress, loanNumber, owner, property, saleOn, cfpbOn }" },
      add_error: { type: "object", description: "{ kind: payment|applied|fees|escrow|insurance|payoff|transfer|lossmit|foreclosure|other, on, what, amount (dollars) }" },
      add_letter: { type: "object", description: "{ type: noe|rfi, errors: [E1] (noe; default: all errors), questions (rfi, one per line), ownerOnly (rfi asking who owns the loan), sentOn, receivedOn, method: certified|mail|fax|online|hand }" },
      update_letter: { type: "object", description: "{ id: L1, sentOn, receivedOn, ackOn, answeredOn, answer, extended }" },
      draft: { type: "string", description: "A letter id (L1) or cfpb" } } },
    edits: true,
    guide: "mortgage_servicer tracks servicer errors and RESPA notices of error or requests for information with their deadlines, and drafts them.",
    run: async (args, ctx) => {
      const M = MortgageServicer, steps = [];
      if (args.set || args.add_error || args.add_letter || args.update_letter || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = M.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the loan"); }
      if (args.add_error) { const r = M.addError(caseData, args.add_error); if (r.error) return ctx.fail(r.error); steps.push(`Added error ${r.added.id}`); }
      if (args.add_letter) { const r = M.addLetter(caseData, args.add_letter); if (r.error) return ctx.fail(r.error); steps.push(`Added letter ${r.letter.id}`); }
      if (args.update_letter) { const { id, ...f } = args.update_letter; const r = M.updateLetter(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated letter ${id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftMortgageServicerDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: M.read(caseData), analysis: M.analysis(caseData), warnings: M.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
