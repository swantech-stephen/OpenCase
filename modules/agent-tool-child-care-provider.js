// Agent tool for child care provider disputes, the same as Child care provider dispute in the menu (#1035)
(function () {
  AgentTools.register({
    name: "child_care_provider",
    description: "A daycare, preschool or babysitter (child care provider) dispute: a deposit not returned, billed tuition after we withdrew or gave notice, a child dropped without notice, or a child hurt without an incident report. " +
      "Records the provider, contract, charges and incidents and drafts a demand for money back, a records request or a licensing complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ name, license, agency, startOn, rate (dollars a week), noticeDays, deposit, depositBack (dollars), withdrewOn, lastDay, droppedOn, droppedNotice (days), demandOn }" },
      add_charge: { type: "object", description: "{ weekOf, amount (dollars), paid }" },
      add_incident: { type: "object", description: "{ date, what, injured, report (written report given) }" },
      update_item: { type: "object", description: "{ id: W1 or I1, paid, amount, what, injured, report }" },
      remove: { type: "string", description: "A charge id like W1 or an incident id like I1" },
      draft: { type: "string", enum: ["demand", "records", "complaint"] } } },
    edits: true,
    guide: "child_care_provider tracks a daycare contract, charges and incidents and drafts a demand, a records request or a licensing complaint.",
    run: async (args, ctx) => {
      const C = ChildCareProvider, steps = [];
      if (["set", "add_charge", "add_incident", "update_item", "remove", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = C.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the provider"); }
      if (args.add_charge) { const r = C.addCharge(caseData, args.add_charge); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.add_incident) { const r = C.addIncident(caseData, args.add_incident); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_item) { const { id, ...f } = args.update_item; const r = C.updateItem(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (args.remove) { const r = C.remove(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftChildCareDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: C.read(caseData), analysis: C.analysis(caseData), warnings: C.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
