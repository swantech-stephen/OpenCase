// Agent tool for a scam or fraud loss (#845), the same as Scam or fraud loss in the menu
(function () {
  AgentTools.register({
    name: "scam_loss",
    description: "Scam or fraud: I got scammed, lost money to a fake seller, romance scam, someone posing as my bank or the IRS, crypto investment scam, tech support scam, or an account takeover; money sent by card, Zelle, Venmo, Cash App, bank transfer, wire, gift cards or crypto. Records each payment and how it was sent; gives the per-method step and the dispute windows (2 business days and 60 days under Regulation E, 60 days for card billing errors); tracks FTC, IC3 and police reports; warns about recovery scams; drafts a bank or card dispute, a wire recall request and a report summary.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ kind: seller|romance|impersonation|investment|tech|job|takeover|other, discoveredOn, ftcOn, ic3On, policeOn, policeNumber, platformOn, notes }" },
      add_payments: { type: "array", items: { type: "object" }, description: "[{ date, amount (dollars), method: credit|debit|ach|p2p|wire|crypto|giftcard|check|cash, to, ref, unauthorized: yes|no, statementOn, disputedOn }]" },
      draft: { type: "string", enum: ["dispute", "wire", "summary"], description: "Draft the bank or card dispute, the wire recall request or the report summary" } } },
    edits: true,
    guide: "scam_loss handles money lost to a scam: per-payment steps, dispute windows, reports and letters.",
    run: async (args, ctx) => {
      const S = ScamLoss, steps = [];
      if (args.set || args.add_payments || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = S.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the scam record"); }
      for (const p of args.add_payments || []) {
        const r = S.addPayment(caseData, typeof p.amount === "number" ? { ...p, amount: String(p.amount) } : p);
        if (r.error) return ctx.fail(r.error);
      }
      if (args.add_payments?.length) steps.push(`Added ${args.add_payments.length} payment${args.add_payments.length === 1 ? "" : "s"}`);
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftScamDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { scam: S.read(caseData), totals: S.totals(caseData), windows: S.windows(caseData), warnings: S.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
