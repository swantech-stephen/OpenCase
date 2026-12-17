// Agent tool for clearing a criminal record (#807), the same as Clear a record in the menu
(function () {
  AgentTools.register({
    name: "record_restriction",
    description: "Clearing a criminal record so it doesn't show on background checks: record restriction, sealing or expungement of an arrest, dismissed charge or conviction. List each arrest or case and its outcome, see the state's starting-point rules and the waiting period from the dates, track requests and petitions, and draft a request to the prosecutor or agency, a petition outline, or a dispute to a background check company.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ state: GA|FL|NC|CA|TX|US, name, otherNames, dob }" },
      add_record: { type: "object", description: "{ charge, caseNumber, agency, court, arrestOn, dispositionOn, sentenceDoneOn, outcome: dismissed|nolle|acquitted|not-charged|diversion|convicted|pending, level: misdemeanor|felony|other }" },
      update_record: { type: "object", description: "{ id, ...fields as in add_record }" },
      add_request: { type: "object", description: "{ kind: agency|court|certificate|background, recordId, to, sentOn, status: draft|pending|granted|denied, decidedOn }" },
      draft: { type: "string", enum: ["request", "petition", "background"], description: "Draft the request to a prosecutor or agency, the petition outline, or the background check dispute" },
      to: { type: "string", description: "Who the drafted letter goes to" } } },
    edits: true,
    guide: "record_restriction lists arrests and cases, checks state starting points and waiting periods for clearing a record, and drafts requests.",
    run: async (args, ctx) => {
      const R = RecordRestriction, steps = [];
      if (args.set || args.add_record || args.update_record || args.add_request || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = R.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the details"); }
      if (args.add_record) { const r = R.addRecord(caseData, args.add_record); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.arrest.charge}`); }
      if (args.update_record) { const { id, ...f } = args.update_record; const r = R.updateRecord(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.arrest.charge}`); }
      if (args.add_request) { const r = R.addRequest(caseData, args.add_request); if (r.error) return ctx.fail(r.error); steps.push(`Logged ${R.KINDS[r.request.kind].toLowerCase()}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftRecordDoc(args.draft, { to: args.to || "" }); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: R.read(caseData), review: R.review(caseData), warnings: R.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
