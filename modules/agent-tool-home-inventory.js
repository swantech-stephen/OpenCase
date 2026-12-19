// Agent tool for the home inventory, the same as Records → Home inventory (#1107)
(function () {
  AgentTools.register({
    name: "home_inventory",
    description: "A room-by-room inventory of belongings at home (what, brand, model, serial, when bought, price paid, how many, photo or receipt) for an insurance, fire, flood, theft or disaster claim. " +
      "Marks items lost or damaged, prints the list, and copies lost items into the Property claim.",
    parameters: { type: "object", properties: {
      address: { type: "string" },
      add: { type: "array", items: { type: "object" }, description: "Items: { room, what, brand, model, serial, boughtOn (YYYY-MM-DD or YYYY), price (dollars), qty, exhibitUid, lost }" },
      update: { type: "object", description: "{ id: HI1, ...same fields }" },
      remove: { type: "string", description: "An item id" },
      to_property_claim: { type: "boolean", description: "Copy items marked lost into Property claim" },
      draft: { type: "string", enum: ["all", "lost"], description: "Put the inventory, or just lost items, in a draft" } } },
    edits: true,
    guide: "home_inventory keeps a room-by-room list of belongings with proof, marks losses, prints it and feeds Property claim.",
    run: async (args, ctx) => {
      const H = HomeInventory, steps = [], added = [];
      if (["address", "add", "update", "remove", "to_property_claim", "draft"].some(k => args[k] != null && args[k] !== false)) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const ok = (r, s) => { if (r.error) throw new Error(r.error); steps.push(s(r)); return r; };
      try {
        if (args.address != null) ok(H.set(caseData, { address: args.address }), () => "Set the address");
        for (const it of (Array.isArray(args.add) ? args.add : []).slice(0, 200)) added.push(ok(H.addItem(caseData, it), r => `Added ${r.item.id}`).item.id);
        if (args.update) { const { id, ...f } = args.update; ok(H.updateItem(caseData, id, f), () => `Updated ${id}`); }
        if (args.remove) ok(H.remove(caseData, args.remove), () => `Removed ${args.remove}`);
        if (args.to_property_claim) ok(H.toPropertyClaim(caseData, window.PropertyClaim), r => `Copied ${r.added.length} item(s) to Property claim`);
      } catch (err) { if (steps.length) saveCaseState(); return ctx.fail(err.message); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { drafted = draftHomeInventory({ lostOnly: args.draft === "lost" }).title; steps.push(`Drafted "${drafted}"`); }
      const t = H.read(caseData);
      return { result: { address: t.address, items: t.items.slice(0, 300), summary: H.summary(caseData), warnings: H.warnings(caseData), added, drafted, note: "Prices are what the user paid, in cents. Don't estimate values or say what a policy covers." }, step: steps.length ? { text: steps.slice(0, 6).join("; ") + (steps.length > 6 ? `; and ${steps.length - 6} more` : "") } : undefined };
    }
  });
})();
