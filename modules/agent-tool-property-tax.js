// Agent tool for a property tax assessment appeal, the same as Property tax appeal in the menu (#948)
(function () {
  AgentTools.register({
    name: "property_tax",
    description: "Property tax assessment appeal: the county raised my home's value or assessment, appeal the assessment notice, the deadline to appeal, a missing homestead, senior, veteran or disability exemption, errors in the property record (square footage, bedrooms), comparable sales with value per square foot, and a board of equalization hearing. " +
      "Reads the assessment notice from an exhibit (values this year and last, exemptions, the printed appeal date), records the notice and comparables, works out what the sales point to, and drafts the appeal letter with a comparables table and a hearing summary.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ county, state, parcel, address, owner, taxYear, noticeOn, appealDays (from the notice), appealBy (a deadline printed on the notice), appealFiledOn, hearingOn, noticeValue (dollars), lastYear (dollars), sqft, exemptions: { homestead|senior|veteran|disability: claimed|missing|\"\" }, notes }" },
      add_errors: { type: "array", items: { type: "object" }, description: "[{ field: sqft|beds|baths|yearBuilt|lot|condition|garage|pool|basement|other, county (what the record says), actual }]" },
      remove_error: { type: "string" },
      add_comps: { type: "array", items: { type: "object" }, description: "[{ address, saleOn, price (dollars), sqft, beds, baths, notes }]" },
      update_comp: { type: "object", description: "{ id, ...fields }" },
      remove_comp: { type: "string" },
      draft: { type: "string", enum: ["appeal", "hearing"] },
      read_notice: { type: "string", description: "An exhibit id (like EX-4): read the assessment notice and show what it says, each with its words" },
      accept: { type: "boolean", description: "With read_notice: fill in Property tax appeal from it (and put a printed appeal date on the calendar). Only when the user asked to." } } },
    edits: true,
    guide: "property_tax reads the assessment notice (read_notice, accept), records a property tax assessment appeal with record errors and comparable sales and drafts the appeal and hearing summary.",
    run: async (args, ctx) => {
      const P = PropertyTax, steps = [];
      let reading = null;
      if (args.read_notice) {
        const ex = (CaseDocs.exhibits(caseData) || []).find(x => String(x.id).toLowerCase() === String(args.read_notice).trim().toLowerCase());
        if (!ex) return ctx.fail(`No exhibit ${args.read_notice}.`);
        const r = await readPropertyTaxNotice(ex, { outside: ctx.inPool });
        if (r.error) return ctx.fail(r.error);
        reading = { from: r.cite, readBy: r.readBy, fields: { ...r.reading.fields, ...(r.reading.county ? { county: r.reading.county } : {}) }, values: r.reading.values, exemptions: r.reading.exemptionsListed, quotes: r.reading.quotes };
        if (args.accept) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); const c = confirmPropertyTaxNotice(r); if (c.error) return ctx.fail(c.error); steps.push(`Filled in from the notice ${r.cite}`); }
      }
      if (args.set || args.add_errors || args.remove_error || args.add_comps || args.update_comp || args.remove_comp || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = P.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the notice"); }
      for (const x of Array.isArray(args.add_errors) ? args.add_errors : []) { const r = P.addError(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_errors?.length) steps.push(`Added ${args.add_errors.length} record error${args.add_errors.length === 1 ? "" : "s"}`);
      if (args.remove_error) { const r = P.removeError(caseData, args.remove_error); if (r.error) return ctx.fail(r.error); steps.push("Removed a record error"); }
      for (const x of Array.isArray(args.add_comps) ? args.add_comps : []) { const r = P.addComp(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_comps?.length) steps.push(`Added ${args.add_comps.length} comparable sale${args.add_comps.length === 1 ? "" : "s"}`);
      if (args.update_comp) { const { id, ...f } = args.update_comp; const r = P.updateComp(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push("Updated a sale"); }
      if (args.remove_comp) { const r = P.removeComp(caseData, args.remove_comp); if (r.error) return ctx.fail(r.error); steps.push("Removed a sale"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftPropertyTaxDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const t = P.read(caseData);
      return { result: { record: t, appealDue: P.appealDue(t), analysis: P.analysis(caseData), warnings: P.warnings(caseData), drafted, ...(reading ? { notice: reading, accepted: !!args.accept } : {}), note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
