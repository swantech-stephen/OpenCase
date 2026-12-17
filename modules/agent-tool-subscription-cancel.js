// Agent tool for subscription cancellations (#903), the same as "Subscription won't cancel" in the menu
(function () {
  AgentTools.register({
    name: "subscription_cancel",
    description: "Subscription won't cancel: a gym, app, magazine, streaming or software subscription keeps charging after I cancelled, or auto-renewed without telling me. Records the company, the plan, each charge, every attempt to cancel, " +
      "the state's automatic renewal law and the 60-day card dispute window; totals what was charged after cancelling. Drafts a cancellation and refund request, a card dispute letter, and complaints to the state attorney general and the FTC.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ company, plan, state (two letters), signupOn, signupMethod: online|phone|store, price (dollars), period: weekly|monthly|yearly, payment: credit|debit|other, renewalNotice: yes|no|unsure, notes }" },
      add_charges: { type: "array", items: { type: "object" }, description: "[{ date: YYYY-MM-DD, amount (dollars), note }]" },
      add_attempts: { type: "array", items: { type: "object" }, description: "[{ date: YYYY-MM-DD, method: online|phone|email|chat|letter|store, confirmation, said }]" },
      remove: { type: "object", description: "{ list: charges|attempts, id }" },
      draft: { type: "string", enum: ["cancel", "dispute", "ag", "ftc"] } } },
    edits: true,
    guide: "subscription_cancel handles a subscription that keeps charging after cancelling: charges, cancellation attempts, the renewal law, dispute windows and drafts.",
    run: async (args, ctx) => {
      const S = SubscriptionCancel, steps = [];
      if (args.set || args.add_charges || args.add_attempts || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const s = { ...args.set }; if (typeof s.price === "number") s.price = String(s.price); const r = S.set(caseData, s); if (r.error) return ctx.fail(r.error); steps.push("Updated the subscription"); }
      for (const x of Array.isArray(args.add_charges) ? args.add_charges : []) { const f = { ...(x || {}) }; if (typeof f.amount === "number") f.amount = String(f.amount); const r = S.addCharge(caseData, f); if (r.error) return ctx.fail(r.error); }
      if (args.add_charges?.length) steps.push(`Added ${args.add_charges.length} charge${args.add_charges.length === 1 ? "" : "s"}`);
      for (const x of Array.isArray(args.add_attempts) ? args.add_attempts : []) { const r = S.addAttempt(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_attempts?.length) steps.push(`Added ${args.add_attempts.length} cancellation attempt${args.add_attempts.length === 1 ? "" : "s"}`);
      if (args.remove) { const r = S.remove(caseData, args.remove.list, args.remove.id); if (r.error) return ctx.fail(r.error); steps.push("Removed an entry"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftSubscriptionCancelDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: S.read(caseData), account: S.account(caseData), law: S.law(caseData), warnings: S.warnings(caseData), drafted, note: "Amounts are in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
