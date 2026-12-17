// Agent tool for removing personal information from data brokers and people-search sites (#959)
(function () {
  AgentTools.register({
    name: "data_brokers",
    description: "Remove my personal information (home address, phone, relatives, age) from data brokers and people-search sites like Spokeo or Whitepages: opt-out, state privacy deletion request, follow up, and look again when the listing comes back. " +
      "Records each site, what it shows and when removal was asked or done, and drafts a deletion request or a dated removal log. It does not visit the sites. (Posts or photos about you: use content_takedown.)",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ name, state (two letters) }" },
      add_common: { type: "boolean", description: "Add the well-known people-search sites to search one by one" },
      add_sites: { type: "array", items: { type: "object" }, description: "[{ site, url, shows: [address|phone|email|relatives|age|photo|work|past], foundOn, method: form|email|privacy|mail, askedOn, removedOn, relistedOn, notListed }]" },
      update_site: { type: "object", description: "{ id, ...fields } e.g. { id: 'B2', removedOn: '2026-12-01' }" },
      remove_site: { type: "string" },
      draft: { type: "string", enum: ["request", "log"] },
      site_id: { type: "string", description: "For draft request: which site (B1...)" } } },
    edits: true,
    guide: "data_brokers tracks people-search listings and removal requests and drafts the deletion request or a removal log.",
    run: async (args, ctx) => {
      const B = DataBrokers, steps = [];
      if (args.set || args.add_common || args.add_sites || args.update_site || args.remove_site || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = B.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated name and state"); }
      if (args.add_common) steps.push(`Added ${B.addCommon(caseData).added.length} common sites`);
      for (const x of Array.isArray(args.add_sites) ? args.add_sites : []) { const r = B.addSite(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_sites?.length) steps.push(`Added ${args.add_sites.length} site${args.add_sites.length === 1 ? "" : "s"}`);
      if (args.update_site) { const { id, ...f } = args.update_site; const r = B.updateSite(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${id}`); }
      if (args.remove_site) { const r = B.removeSite(caseData, args.remove_site); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove_site}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftDataBrokerDoc(args.draft, args.site_id || ""); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const rec = B.read(caseData);
      return { result: { record: rec, status: rec.sites.map(x => ({ id: x.id, site: x.site, ...B.status(x) })), counts: B.counts(caseData), warnings: B.warnings(caseData), drafted, note: "Screenshots are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
