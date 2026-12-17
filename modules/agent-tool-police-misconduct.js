// Agent tool for police misconduct (#870), the same as Police misconduct in the menu
(function () {
  AgentTools.register({
    name: "police_misconduct",
    description: "Police misconduct: excessive force, police brutality, an unlawful search, a false or unlawful arrest, property taken by police, or abusive officers. " +
      "Records the officers (name, badge, car), what happened, injuries, witnesses and body camera or dash camera video; a complaint to internal affairs or a civilian review board; " +
      "the civil rights (42 U.S.C. § 1983) time limit and notice of claim. Drafts the complaint, a public records request for reports and video, and a preservation demand.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ happenedOn, place, agency, agencyKind: city|county|state|federal|campus|other, force, search, arrest, property, abuse (true/false), narrative, injured, injuries, medicalOn, photos, charged: none|pending|dismissed|convicted, witnesses, bodycam, dashcam, bystander, business (true/false), complaintTo: ia|board|chief|other, complaintFiledOn, complaintNumber, recordsRequestedOn, preservationSentOn, piYears, notes }" },
      add: { type: "array", description: "Officers to add", items: { type: "object", properties: { name: { type: "string" }, badge: { type: "string" }, car: { type: "string" }, did: { type: "string" } } } },
      remove: { type: "string", description: "Officer id to remove" },
      draft: { type: "string", enum: ["complaint", "records", "preserve"], description: "Draft the complaint to internal affairs, the records request or the preservation demand" } } },
    edits: true,
    guide: "police_misconduct handles excessive force, unlawful searches or arrests and complaints about officers. A notice of claim to the city or county is presuit_notices.",
    run: async (args, ctx) => {
      const P = PoliceMisconduct, steps = [];
      if (args.set || args.add || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const f = { ...args.set }; if ("piYears" in f) f.piYears = String(f.piYears);
        const r = P.set(caseData, f); if (r.error) return ctx.fail(r.error); steps.push("Updated the police misconduct record");
      }
      for (const x of Array.isArray(args.add) ? args.add : []) { const r = P.addOfficer(caseData, x); if (r.error) return ctx.fail(r.error); }
      if (Array.isArray(args.add) && args.add.length) steps.push(`Added ${args.add.length} officer${args.add.length === 1 ? "" : "s"}`);
      if (args.remove) { const r = P.removeOfficer(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed an officer"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftPoliceMisconductDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: P.read(caseData), period: P.period(caseData), dates: P.dates(caseData), warnings: P.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
