// Agent tool for objections to the jury charge (#735): same requests, objections, review, script and draft as the window.
(function () {
  AgentTools.register({
    name: "instruction_objections",
    description: "Jury charge and jury instructions at the charge conference (Rule 51, O.C.G.A. § 5-5-24): what the judge did with each requested instruction (given, modified, refused), " +
      "the court's charge wording checked for a missing element or wrong burden of proof, exceptions to the charge with grounds, a script and the written filing.",
    parameters: {
      type: "object",
      properties: {
        requests: { type: "array", items: { type: "object", properties: { no: { type: "number" }, status: { type: "string", enum: Object.keys(InstructionObjections.REQUEST_STATUS) }, courtText: { type: "string" }, grounds: { type: "string" }, raisedOn: { type: "string" } }, required: ["no"] } },
        addObjections: { type: "array", items: { type: "object", properties: { charge: { type: "string" }, problem: { type: "string", enum: Object.keys(InstructionObjections.PROBLEMS) }, grounds: { type: "string" }, cite: { type: "string" }, raisedOn: { type: "string" } }, required: ["charge"] } },
        conferenceOn: { type: "string", description: "YYYY-MM-DD" }, chargedOn: { type: "string", description: "YYYY-MM-DD" },
        draft: { type: "boolean", description: "Draft the written objections" }
      }
    },
    edits: true,
    subagents: true,
    guide: "Before the jury is charged, use instruction_objections to record rulings on our requests and object to the charge with grounds.",
    run: async (args, ctx) => {
      const I = InstructionObjections, o = lawPartyNameOpts();
      const reqs = Array.isArray(args.requests) ? args.requests : [], adds = Array.isArray(args.addObjections) ? args.addObjections : [];
      const dates = Object.fromEntries(["conferenceOn", "chargedOn"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let drafted = null;
      if (reqs.length || adds.length || Object.keys(dates).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        for (const r of reqs) { const { no, ...f } = r; const x = I.setRequest(caseData, no, f); if (x.error) return ctx.fail(x.error); }
        for (const a of adds) { const x = I.addObjection(caseData, a); if (x.error) return ctx.fail(x.error); }
        I.set(caseData, dates);
        if (args.draft) drafted = draftInstructionObjections();
        saveCaseState();
      }
      return { result: { ...I.state(caseData), review: I.review(caseData, o), checklist: I.checklist(caseData, o), script: I.scriptText(caseData, o), warnings: I.warnings(caseData, o), drafted, note: "This is information, not legal advice." },
        step: { text: drafted ? `Drafted: ${drafted.title}` : "Checked objections to the jury charge" } };
    }
  });
})();
