// Agent tool for tax preparer problems, the same as Tax preparer problems in the menu (#1033)
(function () {
  AgentTools.register({
    name: "tax_preparer",
    description: "A paid tax preparer who filed a wrong or inflated return, took fees out of the refund, sent the refund to someone else's account, didn't sign the return, or disappeared after an IRS notice. " +
      "Records the preparer, returns and notices and drafts a demand to the preparer, an IRS complaint (Forms 14157, 14157-A) or a state complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ name, business, ptin, signed (true if the preparer signed the return) }" },
      add_return: { type: "object", description: "{ year, fee, promised, received (dollars), account: own|other|card|unknown, transfer (fees taken from the refund), agreed (signed for that), falseItems }" },
      update_return: { type: "object", description: "{ id: R1, ...any add_return field }" },
      add_notice: { type: "object", description: "{ from: irs|state, form, date, respondBy, done }" },
      update_notice: { type: "object", description: "{ id: N1, form, date, respondBy, done }" },
      remove: { type: "string", description: "A return id like R1 or a notice id like N1" },
      draft: { type: "string", enum: ["demand", "irs", "state"] } } },
    edits: true,
    guide: "tax_preparer tracks a tax preparer's returns and notices and drafts a demand, an IRS complaint or a state complaint.",
    run: async (args, ctx) => {
      const T = TaxPreparer, steps = [];
      if (["set", "add_return", "update_return", "add_notice", "update_notice", "remove", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { T.set(caseData, args.set); steps.push("Updated the preparer"); }
      if (args.add_return) { const r = T.addReturn(caseData, args.add_return); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_return) { const { id, ...f } = args.update_return; const r = T.updateReturn(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (args.add_notice) { const r = T.addNotice(caseData, args.add_notice); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.item.id}`); }
      if (args.update_notice) { const { id, ...f } = args.update_notice; const r = T.updateNotice(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${r.item.id}`); }
      if (args.remove) { const r = T.remove(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push(`Removed ${args.remove}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftTaxPreparerDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: T.read(caseData), analysis: T.analysis(caseData), warnings: T.warnings(caseData), drafted, note: "Money is in cents. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
