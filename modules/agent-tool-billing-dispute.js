// Agent tool for card billing errors and chargebacks (#806), the same as Card billing dispute in the menu
(function () {
  AgentTools.register({
    name: "billing_dispute",
    description: "Dispute a credit card or debit card charge (chargeback): a purchase never received, not as described, cancelled, charged twice or not authorized. Tracks merchant contacts, the 60-day billing error notice under the Fair Credit Billing Act or Regulation E, the issuer's time to answer, and drafts the refund request and the billing error notice.",
    parameters: { type: "object", properties: {
      charge: { type: "object", description: "Add a charge: { merchant, amount, account: credit|debit, reason: unauthorized|not-received|not-as-described|wrong-amount|duplicate|cancelled|other, chargedOn, statementOn, issuer, issuerAddress, last4, what, lostOn, noticeSentOn }" },
      id: { type: "string", description: "The charge to update, log a contact on or draft for (C1, C2…)" },
      update: { type: "object", description: "Fields to change on id (same as charge, plus provisionalCreditOn, resolvedOn, outcome)" },
      contact: { type: "object", description: "Log a merchant contact on id: { on, how, who, result }" },
      letter: { type: "string", enum: ["merchant", "notice"], description: "Draft the refund request or the billing error notice for id" } } },
    edits: true,
    guide: "billing_dispute tracks a disputed card charge, its 60-day notice and the issuer's dates, and drafts the letters.",
    run: async (args, ctx) => {
      const B = BillingDispute;
      if (args.charge || args.update || args.contact || args.letter) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const steps = [];
      let id = args.id;
      if (args.charge) { const r = B.add(caseData, args.charge); if (r.error) return ctx.fail(r.error); id = r.charge.id; steps.push(`Added ${r.charge.merchant} (${id})`); }
      if (args.update) { const r = B.update(caseData, id, args.update); if (r.error) return ctx.fail(r.error); steps.push("Updated the charge"); }
      if (args.contact) { const r = B.addContact(caseData, id, args.contact); if (r.error) return ctx.fail(r.error); steps.push("Logged a merchant contact"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.letter) { const r = draftBillingLetter(id, args.letter); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const charges = B.list(caseData).map(c => ({ ...c, status: B.status(c) }));
      return { result: { charges, warnings: B.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
