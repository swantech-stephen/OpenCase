// Agent tool for a guardianship (#882), the same as Guardianship in the menu
(function () {
  AgentTools.register({
    name: "guardianship",
    description: "Guardianship or conservatorship: asking a court to be guardian for an adult who can't make decisions (dementia, disability) or for a minor, or facing a guardianship petition about yourself or a relative. " +
      "Less restrictive options (power of attorney, health care proxy, supported decision-making), relatives to notify, the steps, the person's rights, the inventory and yearly report dates, " +
      "and drafts: a petition worksheet, a notice list, an inventory and an annual report outline.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ role: petitioner|respondent|relative, person, age: adult|minor, relationship, scope: full|limited|person|property, why, petitionedOn, hearingOn, appointedOn, inventoryOn, lastReportOn, inventoryDays, notes }" },
      tried: { type: "array", items: { type: "string" }, description: "Less restrictive options tried: poa, healthProxy, supported, representative, trust, other" },
      done: { type: "array", items: { type: "string" }, description: "Steps finished: alternatives, petition, evaluation, notice, visitor, hearing, bond, letters, inventory, report, review" },
      relatives: { type: "array", description: "Relatives and others to notify", items: { type: "object", properties: { name: { type: "string" }, relation: { type: "string" }, address: { type: "string" }, noticedOn: { type: "string" } } } },
      assets: { type: "array", description: "Property and income", items: { type: "object", properties: { what: { type: "string" }, value: { type: "string", description: "dollars" }, income: { type: "string", description: "dollars a month" } } } },
      remove: { type: "object", description: "{ group: relatives|assets, id }" },
      draft: { type: "string", enum: ["petition", "notice", "inventory", "report"], description: "Draft the petition worksheet, the notice list, the inventory or the annual report outline" } } },
    edits: true,
    guide: "guardianship handles guardianship or conservatorship petitions, the person's rights and the guardian's inventory and reports. Money taken from an older person is elder_exploitation.",
    run: async (args, ctx) => {
      const G = Guardianship, steps = [], s$ = v => (v == null ? "" : String(v));
      if (args.set || args.tried || args.done || args.relatives || args.assets || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const f = { ...args.set }; if ("inventoryDays" in f) f.inventoryDays = s$(f.inventoryDays); const r = G.set(caseData, f); if (r.error) return ctx.fail(r.error); steps.push("Updated the guardianship record"); }
      for (const [group, list] of [["tried", args.tried], ["done", args.done]]) for (const k of Array.isArray(list) ? list : []) { const r = G.toggle(caseData, group, k, true); if (r.error) return ctx.fail(r.error); }
      if ((args.tried || []).length || (args.done || []).length) steps.push("Checked off options and steps");
      for (const x of Array.isArray(args.relatives) ? args.relatives : []) { const r = G.addRelative(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      for (const x of Array.isArray(args.assets) ? args.assets : []) { const r = G.addAsset(caseData, { what: x && x.what, value: s$(x && x.value), income: s$(x && x.income) }); if (r.error) return ctx.fail(r.error); }
      if ((args.relatives || []).length || (args.assets || []).length) steps.push(`Added ${(args.relatives || []).length + (args.assets || []).length} entr${(args.relatives || []).length + (args.assets || []).length === 1 ? "y" : "ies"}`);
      if (args.remove) { const r = G.remove(caseData, args.remove.group, args.remove.id); if (r.error) return ctx.fail(r.error); steps.push("Removed an entry"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftGuardianshipDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const rec = G.read(caseData), sum = G.totals(caseData);
      return { result: { record: { ...rec, assets: rec.assets.map(x => ({ ...x, value: G.money(x.value), income: G.money(x.income) })) }, totals: { value: G.money(sum.value), income: G.money(sum.income) },
        steps: G.steps(caseData), state: G.state(caseData), dates: G.dates(caseData), warnings: G.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
