// Agent tool for a storage unit lien sale, the same as Storage unit lien sale in the menu (#914)
(function () {
  AgentTools.register({
    name: "storage_lien",
    description: "A self-storage facility says I owe rent and will auction or sell what's in my storage unit (a lien sale), or locked me out of the unit. " +
      "Records the facility, unit, sale date, the notices received and each charge I agree with or dispute; shows the days until the sale and the last day to pay; drafts a dispute, a request to postpone the sale and a request for my personal papers and photos.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ facility, address, unit, state, rent (dollars), claimed (dollars), paidThrough, saleOn, military (true/false), disputeSentOn, notes }" },
      add_charges: { type: "array", items: { type: "object" }, description: "[{ desc, amount (dollars), agree (true/false) }]" },
      add_notices: { type: "array", items: { type: "object" }, description: "[{ date: YYYY-MM-DD, how: certified|mail|email|text|posted|ad|other, said }]" },
      remove: { type: "string", description: "id of a charge or notice" },
      draft: { type: "string", enum: ["dispute", "postpone", "papers"] } } },
    edits: true,
    guide: "storage_lien handles a storage unit lien sale or auction: the sale date, notices, charges and drafts.",
    run: async (args, ctx) => {
      const S = StorageLien, steps = [];
      if (args.set || args.add_charges || args.add_notices || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const s = { ...args.set }; ["rent", "claimed"].forEach(k => { if (typeof s[k] === "number") s[k] = String(s[k]); }); const r = S.set(caseData, s); if (r.error) return ctx.fail(r.error); steps.push("Updated the storage unit"); }
      for (const x of Array.isArray(args.add_charges) ? args.add_charges : []) { const f = { ...(x || {}) }; if (typeof f.amount === "number") f.amount = String(f.amount); const r = S.addCharge(caseData, f); if (r.error) return ctx.fail(r.error); }
      if (args.add_charges?.length) steps.push(`Added ${args.add_charges.length} charge${args.add_charges.length === 1 ? "" : "s"}`);
      for (const x of Array.isArray(args.add_notices) ? args.add_notices : []) { const r = S.addNotice(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_notices?.length) steps.push(`Added ${args.add_notices.length} notice${args.add_notices.length === 1 ? "" : "s"}`);
      if (args.remove) { const r = S.remove(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed an entry"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftStorageLienDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: S.read(caseData), totals: S.totals(caseData), dates: S.dates(caseData), warnings: S.warnings(caseData), drafted, note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
