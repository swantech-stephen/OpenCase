// Agent tool for a bank or credit union that froze, held or closed my account, the same as Bank froze or closed my
// account in the menu (#924)
(function () {
  AgentTools.register({
    name: "bank_freeze",
    description: "My bank or credit union (or an app like Cash App or Chime) froze, put a hold on, or closed my account and won't release my money. " +
      "Records the account, what they did, the money held, the likely cause (garnishment, fraud review, closure, ChexSystems), federal benefits deposited, and payments that bounced; " +
      "names the regulator to complain to (OCC, FDIC, Federal Reserve, NCUA, state, CFPB); drafts a demand to release the money and a complaint summary.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ bank, kind: bank|creditunion|app, charter: national|state|federal, account (last 4), state, action: frozen|held|closed, frozenOn, balance (dollars), cause: garnish|fraud|closure|chex|unknown, reasonGiven, benefits (true/false), reasonAskedOn, releaseAskedOn, complaintOn, notes }" },
      add_bounced: { type: "array", items: { type: "object" }, description: "[{ date: YYYY-MM-DD, payee, amount (dollars), fee (dollars) }]" },
      remove: { type: "string", description: "id of a bounced payment" },
      draft: { type: "string", enum: ["release", "complaint"] } } },
    edits: true,
    guide: "bank_freeze handles a frozen, held or closed bank account: the cause, bounced payments, the regulator and drafts.",
    run: async (args, ctx) => {
      const B = BankFreeze, steps = [];
      if (args.set || args.add_bounced || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = B.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the account"); }
      for (const x of Array.isArray(args.add_bounced) ? args.add_bounced : []) { const r = B.addBounced(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_bounced?.length) steps.push(`Added ${args.add_bounced.length} bounced payment${args.add_bounced.length === 1 ? "" : "s"}`);
      if (args.remove) { const r = B.removeBounced(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed a bounced payment"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftBankFreezeDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: B.read(caseData), totals: B.totals(caseData), regulators: B.regulators(caseData), warnings: B.warnings(caseData), drafted, note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
