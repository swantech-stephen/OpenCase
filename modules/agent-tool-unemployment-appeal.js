// Agent tool for an unemployment appeal (#799), the same as Unemployment appeal in the menu
(function () {
  AgentTools.register({
    name: "unemployment_appeal",
    description: "Unemployment benefits denied: the claim, the appeal deadline from the determination's mailing date by state, the phone hearing (misconduct, quit for good cause, able and available), witnesses, documents to send before the hearing, questions for the employer's witness, and drafts of the appeal letter and a hearing outline.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "Claim details: { state: GA|FL|NC|SC|TN|TX|CA|US, claimNumber, employer, lastDay, employerReason, myReason, determinationOn (mailing date), appealedOn, hearingOn, hearingTime, hearingHow, issue: misconduct|quit|able|other, issueNote }" },
      witness: { type: "object", description: "Add a witness: { name, knows }" },
      document: { type: "object", description: "Add a document for the hearing: { what, sentOn }" },
      question: { type: "string", description: "Add a question for the employer's witness" },
      draft: { type: "string", enum: ["appeal", "outline"], description: "Draft the appeal letter or the hearing outline" } } },
    edits: true,
    guide: "unemployment_appeal works out the appeal deadline for a denied unemployment claim, prepares the hearing and drafts the appeal and outline.",
    run: async (args, ctx) => {
      const U = UnemploymentAppeal, editing = args.set || args.witness || args.document || args.question || args.draft;
      if (editing) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const steps = [];
      for (const [k, fn, text] of [["set", a => U.set(caseData, a), "Updated the claim"], ["witness", a => U.addWitness(caseData, a), "Added a witness"], ["document", a => U.addDocument(caseData, a), "Added a document"], ["question", a => U.addQuestion(caseData, a), "Added a question"]]) {
        if (!args[k]) continue;
        const r = fn(args[k]);
        if (r.error) return ctx.fail(r.error);
        steps.push(text);
      }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftUnemploymentDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { claim: U.read(caseData), appealDue: U.appealDue(caseData), questions: U.questions(caseData), warnings: U.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
