// Agent tool for a traffic ticket (#854), the same as Traffic ticket in the menu
(function () {
  AgentTools.register({
    name: "traffic_ticket",
    description: "Traffic ticket: a speeding ticket, red light or other traffic citation, a traffic court date, whether to pay or plead not guilty, traffic school or deferral, points on my license, " +
      "radar or laser calibration records, a missed court date (failure to appear), or a suspended license from a ticket. Records the citation, court date and choices; drafts a not guilty plea with a request for trial, " +
      "a request for the officer's records, a motion to reset a missed court date and a trial outline with questions for the officer.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ number, issuedOn, offense, statute, court, county, fine (dollars), points, officer, agency, method: radar|lidar|pace|aircraft|camera|visual|other, speed, limit, cdl (true/false), answerBy, courtDate, choice: pay|notGuilty|school|noContest|time, pleaFiledOn, recordsAskedOn, trialOn, missedOn, missedReason, licenseStatus: valid|pending|suspended, licenseReason: fta|fines|points|insurance|other, notes }" },
      add_evidence: { type: "array", items: { type: "object" }, description: "[{ kind: photo|diagram|video|witness|document|other, note }]" },
      draft: { type: "string", enum: ["plea", "records", "reset", "outline"], description: "Draft the not guilty plea, the records request, the motion to reset a missed court date or the trial outline" } } },
    edits: true,
    guide: "traffic_ticket handles a traffic or speeding ticket: the court date, the choices, the officer's records, a missed date and drafts. Unpaid fines and reinstatement are court_debt.",
    run: async (args, ctx) => {
      const T = TrafficTicket, steps = [];
      if (args.set || args.add_evidence || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const s = { ...args.set }; ["fine", "points", "speed", "limit"].forEach(k => { if (typeof s[k] === "number") s[k] = String(s[k]); });
        const r = T.set(caseData, s); if (r.error) return ctx.fail(r.error); steps.push("Updated the traffic ticket");
      }
      for (const x of args.add_evidence || []) { const r = T.addEvidence(caseData, x); if (r.error) return ctx.fail(r.error); }
      if (args.add_evidence?.length) steps.push(`Added ${args.add_evidence.length} piece${args.add_evidence.length === 1 ? "" : "s"} of evidence`);
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftTrafficDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: T.read(caseData), options: T.options(caseData), warnings: T.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
