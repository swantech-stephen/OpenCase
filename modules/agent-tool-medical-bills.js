// Agent tool for medical bills (#794), the same as Medical bills in the menu
(function () {
  AgentTools.register({
    name: "medical_bills",
    description: "Medical bills and hospital debt: each bill and balance, the itemized bill and its lines with possible errors (duplicates, charges after discharge), nonprofit hospital financial assistance (charity care) and its 240-day window, the No Surprises Act dispute over a good-faith estimate, surprise bills (balance billing) for emergency care, an out-of-network doctor at an in-network hospital or an air ambulance, and letters asking for an itemized bill, disputing charges or applying for assistance.",
    parameters: { type: "object", properties: {
      bill: { type: "object", description: "Add a bill: { provider, account, serviceOn, dischargeOn, firstBillOn, charged, insurancePaid, adjustments, patientBalance, estimate, nonprofit, selfPay, collections, surprise: emergency|facility|air, inNetworkShare (from the plan's EOB), consent (signed notice and consent), ancillary (anesthesia, radiology, pathology, lab...) }" },
      billId: { type: "string", description: "The bill to update, add lines to or draft for (B1, B2…)" },
      update: { type: "object", description: "Fields to change on billId (same as bill, plus itemizedRequestedOn, itemizedReceivedOn, faaAppliedOn, faaResult: pending|approved|partial|denied, disputeSentOn)" },
      lines: { type: "string", description: "Itemized lines for billId, one per line: date, code, description, amount" },
      letter: { type: "string", enum: ["itemized", "dispute", "assistance", "surprise", "complaint"], description: "Draft this letter for billId" } } },
    edits: true,
    guide: "medical_bills tracks medical bills, flags itemized lines, the financial assistance and No Surprises Act windows, surprise (balance) bills, and drafts letters.",
    run: async (args, ctx) => {
      if (args.bill || args.update || args.lines || args.letter) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const steps = [];
      let id = args.billId;
      if (args.bill) { const r = MedicalBills.addBill(caseData, args.bill); if (r.error) return ctx.fail(r.error); id = r.bill.id; steps.push(`Added the bill from ${r.bill.provider} (${id})`); }
      if (args.update) { const r = MedicalBills.updateBill(caseData, id, args.update); if (r.error) return ctx.fail(r.error); steps.push("Updated the bill"); }
      if (args.lines) { const r = MedicalBills.importLines(caseData, id, args.lines); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.added} lines`); }
      if (args.bill || args.update || args.lines) saveCaseState();
      let drafted = null;
      if (args.letter) { const r = draftMedicalBillLetter(id, args.letter); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const bills = MedicalBills.bills(caseData).map(b => ({ id: b.id, provider: b.provider, account: b.account, status: MedicalBills.status(b), lines: (b.lines || []).length }));
      return { result: { bills, totals: MedicalBills.totals(caseData), warnings: MedicalBills.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
