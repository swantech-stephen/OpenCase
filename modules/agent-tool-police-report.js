// Agent tool for a police report, the same as Police report in the menu (#971)
(function () {
  AgentTools.register({
    name: "police_report",
    description: "A police report: get a copy, add a supplemental statement, or ask the department to correct mistakes (wrong name, date, plate, a missing witness, my statement left out). " +
      "Lists each error with what it should say and the proof, logs requests to the records unit and their answers, and drafts a copy request, a supplemental statement and a correction request. (Body camera or 911 recordings: use the public records request tool.)",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ agency, reportNo, incidentOn, reportedOn, officer, badge, kind: crash|theft|assault|domestic|property|fraud|other, myRole: victim|driver|witness|accused, state, gotCopyOn, notes }" },
      add_error: { type: "object", description: "{ kind: name|date|statement|fact|damage|witness|vehicle|other, says, should }" },
      add_request: { type: "object", description: "{ what: copy|supplement|correction|other, sentOn, fee (dollars) }" },
      answer_request: { type: "object", description: "{ id: R1, answer, answeredOn }" },
      draft: { type: "string", enum: ["copy", "supplement", "correction"] } } },
    edits: true,
    guide: "police_report tracks a police report's errors and requests to the agency and drafts the copy request, supplemental statement and correction request.",
    run: async (args, ctx) => {
      const P = PoliceReport, steps = [];
      if (args.set || args.add_error || args.add_request || args.answer_request || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = P.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the police report"); }
      if (args.add_error) { const r = P.addError(caseData, args.add_error); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.error_item.id}`); }
      if (args.add_request) { const r = P.addRequest(caseData, args.add_request); if (r.error) return ctx.fail(r.error); steps.push(`Logged request ${r.request.id}`); }
      if (args.answer_request) { const r = P.updateRequest(caseData, args.answer_request.id, args.answer_request); if (r.error) return ctx.fail(r.error); steps.push(`Recorded the answer to ${r.request.id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftPoliceReportDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: P.read(caseData), warnings: P.warnings(caseData), drafted, note: "Proof files are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
