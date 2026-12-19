// Agent tool for chargebacks against the user's business, the same as Customer chargebacks in the menu (#1088)
(function () {
  AgentTools.register({
    name: "merchant_chargeback",
    description: "A customer disputed a card or app payment to my business (a chargeback on Stripe, Square, PayPal or merchant services): record the dispute, its reason and respond-by date, " +
      "suggest which case documents answer the reason, pick evidence, and draft the response to the processor.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ business, processor }" },
      add: { type: "object", description: "{ customer, amount (dollars), reason: not-received|not-as-described|fraud|cancelled|duplicate|credit-not-processed|other, chargedOn, notifiedOn, respondBy, product, deliveredOn, tracking, refundPolicy, contacted }" },
      update: { type: "object", description: "{ id: D1, ...same fields, status: open|responded|won|lost|accepted }" },
      suggest: { type: "string", description: "Dispute id: list the evidence its reason calls for and case exhibits that look like it" },
      pick_evidence: { type: "object", description: "{ id: D1, exhibits: [uid] } adds these exhibits as evidence" },
      draft: { type: "string", description: "Dispute id to draft the response for" } } },
    edits: true,
    guide: "merchant_chargeback records customer chargebacks against the user's business, suggests evidence from the case and drafts the processor response.",
    run: async (args, ctx) => {
      const M = MerchantChargeback, steps = [];
      if (args.set || args.add || args.update || args.pick_evidence || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { M.set(caseData, args.set); steps.push("Updated the business"); }
      let added = null;
      if (args.add) { const r = M.addDispute(caseData, args.add); if (r.error) return ctx.fail(r.error); added = r.dispute.id; steps.push(`Added dispute ${added}`); }
      if (args.update) { const { id, ...f } = args.update; const r = M.updateDispute(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${id}`); }
      if (args.pick_evidence) {
        const known = new Set(chargebackExhibits().map(e => e.uid)), bad = (args.pick_evidence.exhibits || []).filter(u => !known.has(u));
        if (bad.length) return ctx.fail(`Unknown exhibit ${bad.join(", ")}. Use suggest to see exhibit uids.`);
        for (const u of args.pick_evidence.exhibits || []) { const r = M.toggleEvidence(caseData, args.pick_evidence.id, u, true); if (r.error) return ctx.fail(r.error); }
        steps.push(`Picked ${(args.pick_evidence.exhibits || []).length} exhibit(s) for ${args.pick_evidence.id}`);
      }
      if (steps.length) saveCaseState();
      let suggestion = null;
      if (args.suggest) { const ex = chargebackExhibits(); suggestion = M.suggestEvidence(caseData, args.suggest, ex); if (suggestion.error) return ctx.fail(suggestion.error); suggestion.exhibits = ex.filter(e => suggestion.needs.some(n => n.have.includes(e.uid))); }
      let drafted = null;
      if (args.draft) { const r = draftChargebackDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: M.read(caseData), analysis: M.analysis(caseData), warnings: M.warnings(caseData), added, suggestion, drafted, note: "Amounts are in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
