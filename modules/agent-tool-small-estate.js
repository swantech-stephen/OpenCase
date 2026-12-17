// Agent tool for a small estate (#821), the same as Small estate in the menu
(function () {
  AgentTools.register({
    name: "small_estate",
    description: "Someone died and the family needs to collect a bank account, car, final wages or other property without full probate: small estate affidavit or summary administration. Records the person who died, date of death, will, heirs and each asset with its value and whether it passes outside probate (beneficiary or joint owner), totals what counts against the state's limit, the waiting period, and drafts the affidavit outline and letters to banks or employers.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ state: CA|TX|FL|NC|GA|US, name, diedOn, county, will: yes|no|unknown }" },
      add_heir: { type: "object", description: "{ name, relation: spouse|child|parent|sibling|grandchild|other }" },
      add_asset: { type: "object", description: "{ kind: bank|vehicle|wages|personal|real|retirement|insurance|other, description, holder, value (dollars), outside (beneficiary or joint owner) }" },
      update_asset: { type: "object", description: "{ id, ...fields as in add_asset, sentOn, receivedOn }" },
      draft: { type: "string", enum: ["affidavit", "letter"], description: "Draft the affidavit outline, or a letter to an asset's holder (with asset_id)" },
      asset_id: { type: "string", description: "Which asset (A1, A2…)" } } },
    edits: true,
    guide: "small_estate tracks heirs and assets for a small estate affidavit, checks the state limit and waiting period, and drafts letters.",
    run: async (args, ctx) => {
      const E = SmallEstate, steps = [];
      const dollars = f => (f && typeof f.value === "number" ? { ...f, value: String(f.value) } : f);
      if (args.set || args.add_heir || args.add_asset || args.update_asset || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = E.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the estate details"); }
      if (args.add_heir) { const r = E.addHeir(caseData, args.add_heir); if (r.error) return ctx.fail(r.error); steps.push(`Added heir ${r.heir.name}`); }
      if (args.add_asset) { const r = E.addAsset(caseData, dollars(args.add_asset)); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.asset.description}`); }
      if (args.update_asset) { const { id, ...f } = args.update_asset; const r = E.updateAsset(caseData, id, dollars(f)); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.asset.description}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftSmallEstateDoc(args.draft, args.asset_id || ""); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { estate: E.read(caseData), review: E.review(caseData), warnings: E.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
