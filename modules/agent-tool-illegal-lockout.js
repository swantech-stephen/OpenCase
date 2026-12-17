// Agent tool for an illegal lockout (#872), the same as Locked out by a landlord in the menu
(function () {
  AgentTools.register({
    name: "illegal_lockout",
    description: "Locked out by a landlord: the landlord changed the locks, removed my belongings, or shut off water, power, gas or heat to force me out without a court order (self-help eviction, illegal eviction, utility shutoff). " +
      "Steps (police, utility, demand, an emergency hearing to get back in), state penalties, the losses, and drafts: a demand to restore access, an emergency motion worksheet and a list of losses.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ happenedOn, landlord, address, locks, belongings, utilities, threats (true/false), shutOff, taken, courtOrder: none|yes|unsure, policeCalledOn, policeReport, utilityCalledOn, demandSentOn, demandHours, hearingOn, restoredOn, stayingAt, notes }" },
      add: { type: "array", description: "Losses to add", items: { type: "object", properties: { what: { type: "string" }, amount: { type: "string", description: "dollars" } } } },
      remove: { type: "string", description: "Loss id to remove" },
      draft: { type: "string", enum: ["demand", "motion", "damages"], description: "Draft the demand to restore access, the emergency motion worksheet or the list of losses" } } },
    edits: true,
    guide: "illegal_lockout handles a landlord locking a tenant out or shutting off utilities without a court order. A court eviction case is eviction; repairs are tenant_repairs.",
    run: async (args, ctx) => {
      const L = IllegalLockout, steps = [];
      if (args.set || args.add || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const f = { ...args.set }; if ("demandHours" in f) f.demandHours = String(f.demandHours);
        const r = L.set(caseData, f); if (r.error) return ctx.fail(r.error); steps.push("Updated the lockout record");
      }
      for (const x of Array.isArray(args.add) ? args.add : []) { const r = L.addLoss(caseData, { what: x && x.what, amount: x && x.amount != null ? String(x.amount) : "" }); if (r.error) return ctx.fail(r.error); }
      if (Array.isArray(args.add) && args.add.length) steps.push(`Added ${args.add.length} loss${args.add.length === 1 ? "" : "es"}`);
      if (args.remove) { const r = L.removeLoss(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed a loss"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftIllegalLockoutDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const rec = L.read(caseData);
      return { result: { record: { ...rec, losses: rec.losses.map(x => ({ ...x, amount: L.money(x.amount) })) }, total: L.money(L.total(caseData)), state: L.state(caseData), dates: L.dates(caseData), warnings: L.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
