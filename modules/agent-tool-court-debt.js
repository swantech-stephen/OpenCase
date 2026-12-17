// Agent tool for court fines and fees (#830), the same as Court fines and fees in the menu
(function () {
  AgentTools.register({
    name: "court_debt",
    description: "Can't pay a traffic ticket, court fines, fees or court costs: license suspended for unpaid tickets, a failure-to-pay warrant, sent to collections. Records each case owed and payments made; reads income, expenses and benefits from the fee waiver numbers (fill them with save_fee_waiver); flags due dates, warrants and suspensions; drafts a request for a payment plan, community service or a reduction (ability to pay), an ability-to-pay statement, and a request to lift a license suspension.",
    parameters: { type: "object", properties: {
      add_case: { type: "object", description: "{ court, caseNumber, kind: traffic|misdemeanor|civil|other, owed (dollars), dueOn, hearingOn, consequence: license|warrant|collections|none }" },
      update_case: { type: "object", description: "{ id, ...same fields, askedOn, result: plan|service|reduced|waived|denied }" },
      add_payment: { type: "object", description: "{ caseId, on, amount (dollars) }" },
      draft: { type: "string", enum: ["request", "statement", "license"], description: "Draft the ability-to-pay request, the statement, or the license suspension letter" },
      ask: { type: "string", enum: ["plan", "service", "reduced"], description: "With draft request: ask for a payment plan, community service or a reduction" },
      case_id: { type: "string", description: "With draft: which case (default the first with a balance)" } } },
    edits: true,
    guide: "court_debt tracks unpaid fines and court fees and drafts ability-to-pay requests; income comes from the fee waiver numbers.",
    run: async (args, ctx) => {
      const D = CourtDebt, steps = [];
      const dollars = (f, k) => (f && typeof f[k] === "number" ? { ...f, [k]: String(f[k]) } : f);
      if (args.add_case || args.update_case || args.add_payment || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      let added = null;
      if (args.add_case) { const r = D.addCase(caseData, dollars(args.add_case, "owed")); if (r.error) return ctx.fail(r.error); added = r.case.id; steps.push(`Added ${r.case.caseNumber || r.case.court}`); }
      if (args.update_case) { const { id, ...f } = args.update_case; const r = D.updateCase(caseData, id, dollars(f, "owed")); if (r.error) return ctx.fail(r.error); steps.push(`Updated ${id}`); }
      if (args.add_payment) { const f = dollars({ caseId: added, ...args.add_payment }, "amount"); const r = D.addPayment(caseData, f); if (r.error) return ctx.fail(r.error); steps.push(`Logged a ${D.money(r.payment.amount)} payment`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftCourtDebtDoc(args.draft, { id: args.case_id || "", ask: args.ask || "plan" }); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { balances: D.balances(caseData), finances: D.finances(caseData), warnings: D.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
