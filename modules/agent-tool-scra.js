// Agent tool for servicemember protections (#873), the same as Servicemember protections (SCRA) in the menu
(function () {
  AgentTools.register({
    name: "scra",
    description: "Servicemember protections (SCRA, Servicemembers Civil Relief Act) for someone on active duty in the military (Army, Navy, Air Force, Marines, Coast Guard, Space Force), deploying or deployed, a reservist or Guard member called up, or a military dependent: " +
      "stay a lawsuit, stop or reopen a default judgment, cap interest at 6% on a loan or debt from before service (car loan, credit card, mortgage), end a lease because of PCS or deployment orders, eviction, foreclosure and repossession. " +
      "Records branch and active duty dates, works out the deadlines, and drafts the interest request, lease termination notice, stay request and default judgment letter.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ member, branch, status: active|reserve|guard|dependent|veteran, activeFrom, activeTo, ordersOn, dmdcCheckedOn, rentDay, notes }" },
      add: { type: "array", description: "Matters to add", items: { type: "object", properties: {
        kind: { type: "string", enum: ["lawsuit", "default", "interest", "eviction", "foreclosure", "lease", "repo", "other"] },
        party: { type: "string", description: "creditor, landlord or court" }, detail: { type: "string", description: "account, address or case name and number" },
        rate: { type: "string" }, before: { type: "boolean", description: "the debt or lease is from before active duty" }, sentOn: { type: "string" } } } },
      update: { type: "object", description: "{ id, sentOn, done, before, party, detail, rate }" },
      remove: { type: "string", description: "Matter id to remove" },
      draft: { type: "string", enum: ["interest", "lease", "stay", "default"], description: "Draft the 6% interest request, the lease termination notice, the stay request or the default judgment letter" },
      matter_id: { type: "string", description: "Which matter the draft is for (optional)" } } },
    edits: true,
    guide: "scra handles the Servicemembers Civil Relief Act for active duty servicemembers and dependents. A default judgment against someone not in the military is default_judgment or set_aside_default.",
    run: async (args, ctx) => {
      const S = Scra, steps = [];
      if (args.set || args.add || args.update || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const f = { ...args.set }; if ("rentDay" in f) f.rentDay = String(f.rentDay);
        const r = S.set(caseData, f); if (r.error) return ctx.fail(r.error); steps.push("Updated the service record");
      }
      for (const x of Array.isArray(args.add) ? args.add : []) { const r = S.addMatter(caseData, { ...x, rate: x && x.rate != null ? String(x.rate) : "" }); if (r.error) return ctx.fail(r.error); }
      if (Array.isArray(args.add) && args.add.length) steps.push(`Added ${args.add.length} matter${args.add.length === 1 ? "" : "s"}`);
      if (args.update) { const { id, ...f } = args.update; const r = S.updateMatter(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push("Updated a matter"); }
      if (args.remove) { const r = S.removeMatter(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed a matter"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftScraDoc(args.draft, args.matter_id || ""); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: S.read(caseData), dates: S.dates(caseData), inService: S.inService(caseData), warnings: S.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
