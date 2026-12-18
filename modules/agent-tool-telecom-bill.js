// Agent tool for a phone, internet or cable bill dispute, the same as Phone, internet or cable bill in the menu (#1001)
(function () {
  AgentTools.register({
    name: "telecom_bill",
    description: "Phone, cell, internet, cable or satellite TV bill dispute: a promo price not honored, fees for returned equipment (modem, router, cable box), charges after cancelling, and outages billed in full. " +
      "Records the promised price, bills, equipment, outages and calls, works out the overcharge, and drafts a dispute to the provider, an FCC complaint or a card dispute.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ provider, account, service: internet|mobile|home|tv|bundle, promised (monthly dollars), promiseSource: ad|chat|call|store|contract|email, promisedUntil, canceledOn, payment: credit|debit|other, disputedOn }" },
      add_bill: { type: "object", description: "{ month: YYYY-MM, billed (dollars), statementOn }" },
      add_equipment: { type: "object", description: "{ what, returnedOn, tracking, fee (dollars charged) }" },
      add_outage: { type: "object", description: "{ from, to }" },
      add_call: { type: "object", description: "{ date, rep, ref, said }" },
      draft: { type: "string", enum: ["dispute", "fcc", "card"] } } },
    edits: true,
    guide: "telecom_bill tracks a phone, internet or cable billing dispute and drafts a dispute letter, an FCC complaint or a card dispute.",
    run: async (args, ctx) => {
      const T = TelecomBill, steps = [];
      if (["set", "add_bill", "add_equipment", "add_outage", "add_call", "draft"].some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = T.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the account"); }
      for (const [k, fn, label] of [["add_bill", T.addBill, "bill"], ["add_equipment", T.addEquipment, "equipment"], ["add_outage", T.addOutage, "outage"], ["add_call", T.addCall, "call"]]) {
        if (!args[k]) continue; const r = fn(caseData, args[k]); if (r.error) return ctx.fail(r.error); steps.push(`Added ${label} ${r.item.id}`);
      }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftTelecomBillDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: T.read(caseData), analysis: T.analysis(caseData), warnings: T.warnings(caseData), drafted, note: "Money is in cents. The outage credit is an estimate at the promised monthly price. Documents are added from the panel." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
