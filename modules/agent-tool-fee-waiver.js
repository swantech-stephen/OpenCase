// Agent tools for the fee waiver (#499), the same as the Fee waiver window: read the numbers, save what the person
// tells you, and draft the affidavit or declaration.
(function () {
  const groups = (keys) => ({ type: "object", properties: Object.fromEntries(Object.entries(keys).map(([k, d]) => [k, { type: "number", description: `${d}, per month` }])) });
  AgentTools.register({
    name: "fee_waiver_numbers",
    description: "Reads the fee waiver (in forma pauperis, pauper's affidavit) form: household, monthly income and expenses, assets and benefits, how the income compares with the federal poverty guideline, and the monthly averages of household spending in Payments (last 3 full months) to suggest for the expenses. It never says whether the court will grant it.",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "fee_waiver_numbers shows the saved fee waiver numbers against the poverty guideline, and Payments' monthly spending averages (fromPayments) to offer for the expenses; save them with save_fee_waiver only after the person agrees.",
    run: async () => {
      const f = FeeWaiver.clean(caseData.feeWaiver || {});
      return { result: { saved: !!caseData.feeWaiver, fields: f, numbers: FeeWaiver.numbers(f), summary: FeeWaiver.summary(f), law: FeeWaiver.lawOf(feeWaiverLaw()), fromPayments: FeeWaiver.fromPayments(caseData) } };
    }
  });
  AgentTools.register({
    name: "save_fee_waiver",
    description: "Saves what the person tells you for a fee waiver (asking the court to waive filing fees because they can't afford them): household size, monthly income, expenses, assets, benefits, debts; and optionally drafts the affidavit of indigence or federal declaration, like the Fee waiver window. Only use numbers the person gave you.",
    parameters: { type: "object", properties: {
      household: { type: "integer" }, region: { type: "string", enum: Object.keys(FeeWaiver.GUIDELINES.regions) },
      income: groups(FeeWaiver.INCOME), expenses: groups(FeeWaiver.EXPENSES), assets: { type: "object", properties: Object.fromEntries(Object.entries(FeeWaiver.ASSETS).map(([k, d]) => [k, { type: "number", description: d }])) },
      benefits: { type: "array", items: { type: "string", enum: Object.keys(FeeWaiver.BENEFITS) } },
      employer: { type: "string" }, debts: { type: "string" }, explain: { type: "string" },
      outcome: { type: "string", enum: Object.keys(FeeWaiver.OUTCOMES) }, payBy: { type: "string", description: "YYYY-MM-DD, if the court set a date to pay" },
      draft: { type: "boolean", description: "Also draft the affidavit or declaration" } } },
    edits: true,
    guide: "save_fee_waiver records the person's household, income, expenses and assets for a fee waiver and can draft the affidavit; ask for the numbers first.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const { draft, ...fields } = args;
      const old = caseData.feeWaiver || {};
      ["income", "expenses", "assets"].forEach(g => { if (fields[g]) fields[g] = { ...(old[g] || {}), ...fields[g] }; });
      const saved = saveFeeWaiver(fields);
      let drafted = null;
      if (draft) { drafted = draftFeeWaiver(); document.getElementById("pleadingModal")?.close?.(); }
      return { result: { ok: true, numbers: FeeWaiver.numbers(saved), summary: FeeWaiver.summary(saved), drafted: drafted ? drafted.title : null },
        step: { text: drafted ? `Fee waiver saved; drafted ${drafted.title}` : "Fee waiver numbers saved" } };
    }
  });
})();
