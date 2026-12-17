// Agent tool for prison grievances (#890), the same as Prison or jail grievances in the menu
(function () {
  AgentTools.register({
    name: "prison_grievance",
    description: "Prison or jail grievances: a person in prison or jail (or family helping) with a complaint about medical care, use of force, conditions or retaliation, who must exhaust every level of the grievance process before suing (PLRA exhaustion, 42 U.S.C. 1997e). " +
      "The facility's levels and time limits (federal BOP BP-9, BP-10, BP-11 or the state or jail policy), each grievance and its appeals, what's due next and whether it's exhausted, sick-call requests and witnesses; drafts a grievance or appeal, a request for grievance records and an exhaustion timeline.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ facility, idNumber, system: bop|state|jail, levels: [{ name, fileDays, answerDays }], notes }" },
      add: { type: "array", description: "Grievances to add", items: { type: "object", properties: { issue: { type: "string" }, incidentOn: { type: "string" }, people: { type: "string" } } } },
      step: { type: "array", description: "Filings or answers at a level of a grievance", items: { type: "object", properties: { id: { type: "string" }, level: { type: "string", description: "0 for the first level" }, filedOn: { type: "string" }, number: { type: "string" }, answeredOn: { type: "string" }, result: { type: "string", enum: ["granted", "partial", "denied", "rejected"] } } } },
      sickCalls: { type: "array", items: { type: "object", properties: { on: { type: "string" }, request: { type: "string" }, answer: { type: "string" } } } },
      witnesses: { type: "array", items: { type: "object", properties: { name: { type: "string" }, number: { type: "string" }, saw: { type: "string" } } } },
      remove: { type: "object", description: "{ group: grievances|sickCalls|witnesses, id }" },
      draft: { type: "string", enum: ["grievance", "records", "timeline"], description: "Draft the next grievance or appeal (give draftId), the request for grievance records or the exhaustion timeline" },
      draftId: { type: "string", description: "Grievance id, for draft: grievance" } } },
    edits: true,
    guide: "prison_grievance handles grievances and exhaustion for people in prison or jail. Police use of force outside a facility is police_misconduct.",
    run: async (args, ctx) => {
      const P = PrisonGrievance, steps = [];
      if (args.set || args.add || args.step || args.sickCalls || args.witnesses || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = P.set(caseData, { ...args.set }); if (r.error) return ctx.fail(r.error); steps.push("Updated the grievance setup"); }
      for (const x of Array.isArray(args.add) ? args.add : []) { const r = P.addGrievance(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if ((args.add || []).length) steps.push(`Added ${args.add.length} grievance${args.add.length === 1 ? "" : "s"}`);
      for (const x of Array.isArray(args.step) ? args.step : []) { const f = { ...x }; delete f.id; delete f.level; const r = P.setStep(caseData, x && x.id, x && x.level, f); if (r.error) return ctx.fail(r.error); }
      if ((args.step || []).length) steps.push("Recorded grievance steps");
      for (const g of ["sickCalls", "witnesses"]) for (const x of Array.isArray(args[g]) ? args[g] : []) { const r = P.add(caseData, g, x || {}); if (r.error) return ctx.fail(r.error); }
      if ((args.sickCalls || []).length || (args.witnesses || []).length) steps.push("Added requests and witnesses");
      if (args.remove) { const r = P.remove(caseData, args.remove.group, args.remove.id); if (r.error) return ctx.fail(r.error); steps.push("Removed an entry"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftPrisonGrievanceDoc(args.draft, args.draftId); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const rec = P.read(caseData);
      return { result: { record: rec, status: rec.grievances.map(g => ({ id: g.id, issue: g.issue, ...P.status(caseData, g) })), warnings: P.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
