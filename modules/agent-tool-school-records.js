// Agent tool for school records requests and corrections (FERPA), the same as the menu panel (#1042)
(function () {
  AgentTools.register({
    name: "school_records",
    description: "My child's school records under FERPA: get a copy of the student file, the school hasn't sent the records I asked for, correct or remove a wrong record, ask for a hearing, or the school shared records without consent. " +
      "Records requests and disputed records and drafts a records request, a request to amend, a hearing request or a complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ student, school, district, adultStudent, disclosedOn, disclosure }" },
      add_request: { type: "object", description: "{ askedOn, what, receivedOn }" },
      update_request: { type: "object", description: "{ id, what, receivedOn }" },
      add_dispute: { type: "object", description: "{ record, why, asked, answer: waiting|amended|refused|hearingLost, hearingOn, statementFiled }" },
      update_dispute: { type: "object", description: "{ id, record, why, asked, answer, hearingOn, statementFiled }" },
      remove: { type: "string", description: "A request id like R1 or a dispute id like D1" },
      draft: { type: "string", enum: ["request", "amend", "hearing", "complaint"] } } },
    edits: true,
    guide: "school_records tracks FERPA records requests and corrections and drafts a records request, a request to amend, a hearing request or a complaint.",
    run: async (args, ctx) => {
      const S = SchoolRecords, steps = [];
      if (["set", "add_request", "update_request", "add_dispute", "update_dispute", "remove", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = S.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the student"); }
      if (args.add_request) { const r = S.addRequest(caseData, args.add_request); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_request) { const r = S.updateRequest(caseData, args.update_request.id, args.update_request); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (args.add_dispute) { const r = S.addDispute(caseData, args.add_dispute); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_dispute) { const r = S.updateDispute(caseData, args.update_dispute.id, args.update_dispute); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (args.remove) { const r = S.remove(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftSchoolRecordsDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: S.read(caseData), analysis: S.analysis(caseData), warnings: S.warnings(caseData), drafted, note: "Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
