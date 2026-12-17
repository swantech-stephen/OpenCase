// Agent tool for a nursing home or assisted living problem (#846), the same as the menu item
(function () {
  AgentTools.register({
    name: "nursing_home",
    description: "Nursing home or assisted living: my mother, father or family member in a nursing home or assisted living facility fell, has bedsores, got the wrong medication, is neglected or abused, had money or belongings taken, or got a discharge or eviction notice. Records incidents with dates, injuries and who was told; tracks a records request (2 working days in a nursing home), care plan meetings and reports to the ombudsman, state survey agency and Adult Protective Services; tracks the discharge notice and appeal; drafts a letter to the administrator, a records request, a state complaint outline and a discharge appeal.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ kind: nursing|assisted, resident, room, facility, administrator, admittedOn, recordsAskedOn, carePlanAskedOn, ombudsmanOn, surveyOn, apsOn, dischargeNoticeOn, dischargeOn, appealDays, appealedOn, dischargeReason, notes }" },
      add_incidents: { type: "array", items: { type: "object" }, description: "[{ date, kind: fall|pressure|medication|neglect|abuse|money|belongings|other, note, injury, toldWho, photos: true|false }]" },
      draft: { type: "string", enum: ["incident", "records", "survey", "appeal"], description: "Draft the letter to the administrator, the records request, the state complaint outline or the discharge appeal" } } },
    edits: true,
    guide: "nursing_home handles care problems and discharges in a nursing home or assisted living.",
    run: async (args, ctx) => {
      const N = NursingHome, steps = [];
      if (args.set || args.add_incidents || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = N.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the nursing home record"); }
      for (const x of args.add_incidents || []) { const r = N.addIncident(caseData, x); if (r.error) return ctx.fail(r.error); }
      if (args.add_incidents?.length) steps.push(`Added ${args.add_incidents.length} incident${args.add_incidents.length === 1 ? "" : "s"}`);
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftNursingHomeDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: N.read(caseData), dates: N.dates(caseData), warnings: N.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
