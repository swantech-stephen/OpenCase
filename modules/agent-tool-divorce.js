// Agent tool for a divorce (#881), the same as Divorce on your own in the menu
(function () {
  AgentTools.register({
    name: "divorce",
    description: "Divorce on your own: filing for divorce or responding to a spouse's divorce petition (dissolution of marriage). Marriage and separation dates, residency, children, " +
      "agreed (uncontested) or contested, the papers and service, the response deadline, the waiting period, financial disclosures, a list of property and debts marked marital or separate " +
      "with who gets each, and drafts: a financial disclosure worksheet, a proposed property division and a marital settlement agreement outline.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ role: filing|responding, spouse, marriedOn, separatedOn, filedOn, servedOn, disclosedOn, myResidenceSince, county, agreed: agreed|contested|unsure, children (true/false), notes }" },
      done: { type: "array", items: { type: "string" }, description: "Steps finished: residency, petition, service, response, disclosure, parenting, support, class, agreement, final, after" },
      add: { type: "array", description: "Property or debts to add", items: { type: "object", properties: {
        kind: { type: "string", enum: ["asset", "debt"] }, what: { type: "string" }, value: { type: "string", description: "dollars: value of an asset or balance of a debt" },
        owed: { type: "string", description: "dollars still owed on an asset (a mortgage or car loan)" }, holder: { type: "string", enum: ["me", "spouse", "both"] },
        type: { type: "string", enum: ["marital", "separate", "unsure"] }, why: { type: "string" }, to: { type: "string", enum: ["me", "spouse", "sell", "split"] } } } },
      update: { type: "array", description: "Changes to items by id", items: { type: "object", properties: { id: { type: "string" }, holder: { type: "string" }, type: { type: "string" }, to: { type: "string" }, value: { type: "string" }, owed: { type: "string" } } } },
      remove: { type: "string", description: "Item id to remove" },
      draft: { type: "string", enum: ["disclosure", "division", "agreement"], description: "Draft the financial disclosure worksheet, the proposed property division or the settlement agreement outline" } } },
    edits: true,
    guide: "divorce handles a divorce petition or response, property and debt division and the papers. Custody schedules are parenting_plan; support changes are child_support.",
    run: async (args, ctx) => {
      const D = Divorce, steps = [];
      if (args.set || args.done || args.add || args.update || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = D.set(caseData, { ...args.set }); if (r.error) return ctx.fail(r.error); steps.push("Updated the divorce record"); }
      for (const s of Array.isArray(args.done) ? args.done : []) { const r = D.check(caseData, s, true); if (r.error) return ctx.fail(r.error); }
      if (Array.isArray(args.done) && args.done.length) steps.push(`Checked off ${args.done.length} step${args.done.length === 1 ? "" : "s"}`);
      const s$ = v => (v == null ? "" : String(v));
      for (const x of Array.isArray(args.add) ? args.add : []) { const r = D.addItem(caseData, { ...x, value: s$(x && x.value), owed: s$(x && x.owed) }); if (r.error) return ctx.fail(r.error); }
      if (Array.isArray(args.add) && args.add.length) steps.push(`Added ${args.add.length} item${args.add.length === 1 ? "" : "s"}`);
      for (const x of Array.isArray(args.update) ? args.update : []) {
        const f = { ...x }; delete f.id; ["value", "owed"].forEach(k => { if (k in f) f[k] = s$(f[k]); });
        const r = D.updateItem(caseData, x && x.id, f); if (r.error) return ctx.fail(r.error);
      }
      if (Array.isArray(args.update) && args.update.length) steps.push(`Updated ${args.update.length} item${args.update.length === 1 ? "" : "s"}`);
      if (args.remove) { const r = D.removeItem(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed an item"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftDivorceDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const rec = D.read(caseData), sum = D.totals(caseData);
      return { result: { record: { ...rec, items: rec.items.map(x => ({ ...x, value: D.money(x.value), owed: D.money(x.owed), net: D.money(D.net(x)) })) },
        totals: Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, D.money(v)])), steps: D.steps(caseData), state: D.state(caseData), dates: D.dates(caseData), warnings: D.warnings(caseData), drafted },
        step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
