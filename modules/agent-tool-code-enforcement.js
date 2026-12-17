// Agent tool for a city or county code enforcement notice, the same as Code enforcement notice in the menu (#949)
(function () {
  AgentTools.register({
    name: "code_enforcement",
    description: "City or county code enforcement notice of violation: overgrown grass or weeds, junk or inoperable vehicles, trash, unpermitted work or a shed, occupancy, property maintenance. The fix-by date, the appeal date, daily fines adding up, and a hearing. " +
      "Records each violation as fixed, disputed or still open with before-and-after photos, works out the fines so far, and drafts a request for more time, an appeal and hearing request, and a compliance letter. (An HOA notice: use hoa_dispute.)",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ agency, caseNo, address, noticeOn, inspectedOn, fixBy, appealBy, hearingOn, finePerDay (dollars), finesFrom, extensionAskedOn, extendedTo, complianceSentOn, resolvedOn, notes }" },
      add_items: { type: "array", items: { type: "object" }, description: "[{ what, code, status: open|fixed|disputed, fixedOn, why (if disputed) }]" },
      update_item: { type: "object", description: "{ id, ...fields }" },
      remove_item: { type: "string" },
      draft: { type: "string", enum: ["compliance", "extension", "appeal"] },
      extension: { type: "object", description: "For draft extension: { until (YYYY-MM-DD), reason }" } } },
    edits: true,
    guide: "code_enforcement tracks a city code violation notice, its fines and photos, and drafts the extension request, appeal and compliance letter.",
    run: async (args, ctx) => {
      const C = CodeEnforcement, steps = [];
      if (args.set || args.add_items || args.update_item || args.remove_item || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = C.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the notice"); }
      for (const x of Array.isArray(args.add_items) ? args.add_items : []) { const r = C.addItem(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_items?.length) steps.push(`Added ${args.add_items.length} violation${args.add_items.length === 1 ? "" : "s"}`);
      if (args.update_item) { const { id, ...f } = args.update_item; const r = C.updateItem(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${id}`); }
      if (args.remove_item) { const r = C.removeItem(caseData, args.remove_item); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove_item}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftCodeEnforcementDoc(args.draft, args.extension || {}); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: C.read(caseData), fines: C.fines(caseData), warnings: C.warnings(caseData), drafted, note: "Money is in cents. Photos are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
