// Agent tool for business entity records, the same as Records → Business records (#1101)
(function () {
  AgentTools.register({
    name: "business_records",
    description: "Records for the user's own business entity (LLC, corporation, partnership, nonprofit): state, ID number, registered agent, owners and percentages, " +
      "the yearly report to the state and its due date, operating agreement or bylaws, meeting minutes and written consents, and business licenses or permits.",
    parameters: { type: "object", properties: {
      add_business: { type: "object", description: "{ name, kind: llc|corporation|partnership|nonprofit|sole|other, state, number, formedOn, agent, agentAddress, reportDue (MM-DD), agreementOnFile }" },
      update_business: { type: "object", description: "{ id: BE1, ...same fields }" },
      owner: { type: "object", description: "{ business: BE1, name, share (percent), role } adds or updates an owner" },
      report_filed: { type: "object", description: "{ business: BE1, year }" },
      add_decision: { type: "object", description: "{ business: BE1, kind: meeting|consent, on, title, text, present (names), signed }" },
      update_decision: { type: "object", description: "{ id: BD1, ...same fields }" },
      add_license: { type: "object", description: "{ business: BE1, title, due (YYYY-MM-DD), number } kept in Dates and renewals" },
      draft: { type: "string", description: "A decision id (BD1) to put its minutes or written consent in a draft" } } },
    edits: true,
    guide: "business_records keeps a business's state details, owners, yearly report, decisions (minutes, written consents) and licenses.",
    run: async (args, ctx) => {
      const B = BusinessRecords, steps = [];
      if (["add_business", "update_business", "owner", "report_filed", "add_decision", "update_decision", "add_license", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      let added = null, drafted = null;
      const ok = (r, s) => { if (r.error) throw new Error(r.error); steps.push(s(r)); return r; };
      const which = id => id || added || B.read(caseData).entities[0]?.id;
      try {
        if (args.add_business) added = ok(B.addEntity(caseData, args.add_business), r => `Added business ${r.entity.id}`).entity.id;
        if (args.update_business) { const { id, ...f } = args.update_business; ok(B.updateEntity(caseData, id, f), () => `Updated ${id}`); }
        if (args.owner) { const { business, ...f } = args.owner; ok(B.setOwner(caseData, which(business), f), r => `Recorded owner ${r.owner.name}`); }
        if (args.report_filed) ok(B.markReportFiled(caseData, which(args.report_filed.business), args.report_filed.year), () => `Marked the ${args.report_filed.year} report filed`);
        if (args.add_decision) { const { business, ...f } = args.add_decision; ok(B.addDecision(caseData, which(business), f), r => `Added decision ${r.decision.id}`); }
        if (args.update_decision) { const { id, ...f } = args.update_decision; ok(B.updateDecision(caseData, id, f), () => `Updated ${id}`); }
        if (args.add_license) {
          const { business, ...f } = args.add_license, x = B.read(caseData).entities.find(y => y.id === which(business));
          if (!x) throw new Error("Add the business first.");
          ok(Renewals.add(caseData, { ...f, kind: "license", who: x.name }), r => `Added license ${r.item.title}`);
        }
      } catch (err) { if (steps.length) saveCaseState(); return ctx.fail(err.message); }
      if (steps.length) saveCaseState();
      if (args.draft) { const r = draftBusinessDecision(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { records: B.read(caseData), warnings: B.warnings(caseData), added, drafted, note: "Organization only. Don't advise on entity choice, taxes or what a document legally requires; point to the state's business site for due dates and fees." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
