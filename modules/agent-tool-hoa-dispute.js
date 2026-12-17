// Agent tool for an HOA dispute (#800), the same as HOA dispute in the menu
(function () {
  AgentTools.register({
    name: "hoa_dispute",
    description: "Homeowners association (HOA) or condo association dispute: violation notices and fines, cure dates, assessments, late fees and the ledger balance, lien or collection letters, sections of the declaration, bylaws and rules, a records inspection request and a request for a hearing before the board.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ association, manager, account, property, associationAddress, state: FL|GA|US, recordsRequestedOn, recordsReceivedOn }" },
      notice: { type: "object", description: "Add a notice: { on, kind: violation|fine|lien|collection|other, rule, what, amount, cureBy, hearingOffered }" },
      respond: { type: "object", description: "Record a response to a notice: { id, respondedOn, response }" },
      entry: { type: "object", description: "Add a ledger entry: { on, kind: assessment|special|late-fee|interest|fine|legal|payment|credit, amount, note }" },
      section: { type: "object", description: "Add a governing document section: { doc, section, says }" },
      draft: { type: "string", enum: ["records", "hearing"], description: "Draft a records request, or a hearing request for noticeId" },
      noticeId: { type: "string", description: "The notice for a hearing request (N1, N2…)" } } },
    edits: true,
    guide: "hoa_dispute tracks HOA notices, fines and the ledger against the governing documents and drafts records and hearing requests.",
    run: async (args, ctx) => {
      const H = HoaDispute, editing = args.set || args.notice || args.respond || args.entry || args.section || args.draft;
      if (editing) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const steps = [];
      const ops = [["set", a => H.set(caseData, a), "Updated the association"], ["notice", a => H.addNotice(caseData, a), "Added a notice"], ["respond", a => H.respond(caseData, a.id, a), "Recorded the response"], ["entry", a => H.addEntry(caseData, a), "Added a ledger entry"], ["section", a => H.addSection(caseData, a), "Added a section"]];
      for (const [k, fn, text] of ops) {
        if (!args[k]) continue;
        const r = fn(args[k]);
        if (r.error) return ctx.fail(r.error);
        steps.push(text);
      }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftHoaLetter(args.draft, args.noticeId); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { hoa: H.read(caseData), totals: H.totals(caseData), recordsDue: H.recordsDue(caseData), warnings: H.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
