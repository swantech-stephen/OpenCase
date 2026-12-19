// Agent tool for a frozen payment app, online bank or exchange account, the same as the menu panel (#1059)
(function () {
  AgentTools.register({
    name: "frozen_account",
    description: "PayPal, Venmo, Cash App, Zelle, an online bank or a crypto exchange froze the account or is holding money, or made transfers you didn't authorize. " +
      "Keeps the balance held, a contact log, unauthorized transfers with the 60-day reporting limit and 10-business-day investigation, the agreement's hold period and arbitration clause, and drafts an error notice, a demand to release the funds and a CFPB complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ provider, kind: payment-app|bank|exchange|other, account, balance (dollars), frozenOn, reason, holdDays, arbitration, state, demandSentOn, responseDays, complaintOn }" },
      add_contact: { type: "object", description: "{ on, channel: chat|phone|email|letter|app, ticket, said }" },
      add_transfer: { type: "object", description: "{ on, amount (dollars), to, statementOn, reportedOn, creditedOn }: a transfer the person didn't make" },
      update_transfer: { type: "object", description: "{ id: T1, reportedOn, creditedOn }" },
      draft: { type: "string", enum: ["error", "demand", "cfpb"] } } },
    edits: true,
    guide: "frozen_account tracks a frozen payment app, bank or exchange account and unauthorized transfers, and drafts the error notice, demand and CFPB complaint.",
    run: async (args, ctx) => {
      const F = FrozenAccount, steps = [];
      if (args.set || args.add_contact || args.add_transfer || args.update_transfer || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = F.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the frozen account"); }
      if (args.add_contact) { const r = F.addContact(caseData, args.add_contact); if (r.error) return ctx.fail(r.error); steps.push(`Logged contact ${r.contact.id}`); }
      if (args.add_transfer) { const r = F.addTransfer(caseData, args.add_transfer); if (r.error) return ctx.fail(r.error); steps.push(`Added transfer ${r.transfer.id}`); }
      if (args.update_transfer) { const { id, ...rest } = args.update_transfer; const r = F.updateTransfer(caseData, id, rest); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${id}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftFrozenAccountDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: F.read(caseData), analysis: F.analysis(caseData), warnings: F.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
