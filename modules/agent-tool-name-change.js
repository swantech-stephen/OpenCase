// Agent tool for a name change petition (#815), the same as Name change in the menu
(function () {
  AgentTools.register({
    name: "name_change",
    description: "Legally change my name or a child's name: the petition to change name, the state's steps (newspaper publication, waiting period, fingerprints, the other parent's consent or notice), dates from the filing, and after the order the list of agencies to update (Social Security, driver's license, passport, banks). Drafts a petition outline, the newspaper notice and letters to agencies.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ state: GA|FL|CA|TX|NC|US, person: adult|child, county, currentName, newName, reason, address, otherParent, otherParentConsents, newspaper, filedOn, publishStartOn, hearingOn, orderOn } (dates YYYY-MM-DD)" },
      add_agency: { type: "string", description: "Another agency or company to update after the order" },
      agency_done: { type: "object", description: "{ id, doneOn } marks an agency updated" },
      draft: { type: "string", enum: ["petition", "notice", "agency"], description: "Draft the petition outline, the newspaper notice, or a letter to an agency (with agency_id)" },
      agency_id: { type: "string", description: "Which agency the letter goes to (G1, G2…)" } } },
    edits: true,
    guide: "name_change tracks a name change petition: state steps, publication and hearing dates, agencies to update, and drafts.",
    run: async (args, ctx) => {
      const N = NameChange, steps = [];
      if (args.set || args.add_agency || args.agency_done || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = N.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the details"); }
      if (args.add_agency) { const r = N.addAgency(caseData, args.add_agency); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.agency.name}`); }
      if (args.agency_done) { const r = N.setAgency(caseData, args.agency_done.id, args.agency_done.doneOn || new Date().toISOString().slice(0, 10)); if (r.error) return ctx.fail(r.error); steps.push(`Marked ${r.agency.name} updated`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftNameChangeDoc(args.draft, { agencyId: args.agency_id || "" }); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { nameChange: N.read(caseData), timeline: N.timeline(caseData), warnings: N.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
