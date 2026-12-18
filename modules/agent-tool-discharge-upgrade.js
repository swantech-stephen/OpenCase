// Agent tool for military discharge upgrades, the same as Military discharge upgrade in the menu (#1037)
(function () {
  AgentTools.register({
    name: "discharge_upgrade",
    description: "Upgrade a military discharge (other than honorable, general, bad conduct) or change the narrative reason: the Discharge Review Board (DD-293, 15 years) or Board for Correction of Military Records (DD-149), liberal consideration for PTSD, TBI or military sexual trauma, and getting the DD-214 and service records. " +
      "Records the service, conditions, records and applications and drafts an SF-180 records request, a personal statement outline or an application cover letter.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ branch: army|navy|marines|airforce|spaceforce|coastguard, enteredOn, separatedOn, characterization: honorable|general|oth|bcd|dd|uncharacterized, reason, codes, courtMartial, conditions: { ptsd, tbi, mh, mst }, records: { dd214, str, ompf, va }, requestedOn }" },
      add_application: { type: "object", description: "{ board: drb|bcmr, filedOn, decidedOn, result: pending|granted|partial|denied }" },
      update_application: { type: "object", description: "{ id: A1, ...any add_application field }" },
      remove_application: { type: "string", description: "An application id like A1" },
      draft: { type: "string", enum: ["records", "statement", "application"] } } },
    edits: true,
    guide: "discharge_upgrade picks the right board for a military discharge upgrade and drafts an SF-180 records request, a personal statement outline or an application cover letter.",
    run: async (args, ctx) => {
      const D = DischargeUpgrade, steps = [];
      if (["set", "add_application", "update_application", "remove_application", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = D.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the service record"); }
      if (args.add_application) { const r = D.addApplication(caseData, args.add_application); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_application) { const { id, ...f } = args.update_application; const r = D.updateApplication(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (args.remove_application) { const r = D.removeApplication(caseData, args.remove_application); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove_application}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftDischargeDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: D.read(caseData), analysis: D.analysis(caseData), warnings: D.warnings(caseData), drafted, note: "Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
