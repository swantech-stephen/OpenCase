// Agent tool for a defective product or warranty (#863), the same as Defective product or warranty in the menu
(function () {
  AgentTools.register({
    name: "product_warranty",
    description: "Defective product or warranty: an appliance, phone, laptop, furniture or other product I bought broke or is defective, and the seller or manufacturer won't honor the warranty, repair, replace or refund it. " +
      "Implied warranty of merchantability, Magnuson-Moss written warranties, notice of breach, recalls and unsafe products, the 4-year time limit. Drafts a notice of defect, a demand letter and a small claims statement.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ product, model, serial, seller, maker, boughtOn, deliveredOn, price (dollars), paidWith: credit|debit|cash|financed|other, warrantyKind: full|limited|none|asIs, warrantyMonths, problem, failedOn, unsafe, injured, recallChecked (true/false), noticeSentOn, demandSentOn, demandDays, want: repair|replace|refund, status: waiting|refused|offered|resolved, notes }" },
      add: { type: "array", description: "Repair requests to add", items: { type: "object", properties: { date: { type: "string" }, who: { type: "string", enum: ["seller", "maker", "shop"] }, asked: { type: "string" }, answer: { type: "string" } } } },
      remove: { type: "string", description: "Repair request id to remove" },
      draft: { type: "string", enum: ["notice", "demand", "small"], description: "Draft the notice of defect, the demand letter or the small claims statement" } } },
    edits: true,
    guide: "product_warranty handles a defective product and warranty claims against the seller or maker. A car with repeat repairs is vehicle_claim (lemon law); disputing the card charge itself is billing_dispute.",
    run: async (args, ctx) => {
      const P = ProductWarranty, steps = [];
      if (args.set || args.add || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const f = { ...args.set }; ["price", "warrantyMonths", "demandDays"].forEach(k => { if (k in f) f[k] = String(f[k]); });
        const r = P.set(caseData, f); if (r.error) return ctx.fail(r.error); steps.push("Updated the product warranty record");
      }
      for (const x of Array.isArray(args.add) ? args.add : []) { const r = P.addRepair(caseData, x); if (r.error) return ctx.fail(r.error); }
      if (Array.isArray(args.add) && args.add.length) steps.push(`Added ${args.add.length} repair request${args.add.length === 1 ? "" : "s"}`);
      if (args.remove) { const r = P.removeRepair(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed a repair request"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftProductWarrantyDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const rec = P.read(caseData);
      return { result: { record: { ...rec, price: P.money(rec.price) }, dates: P.dates(caseData), warnings: P.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
