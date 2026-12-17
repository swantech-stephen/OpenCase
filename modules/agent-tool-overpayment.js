// Agent tool for a benefit overpayment (#828), the same as Benefit overpayment in the menu
(function () {
  AgentTools.register({
    name: "overpayment",
    description: "Benefit overpayment notice (Social Security, SSI, unemployment, SNAP) saying I was overpaid and must pay it back. Records the notice, amount, period, reason, how it's collected, whether the change was reported, and a monthly budget; computes the windows to stop collection and to appeal; explains appeal vs waiver; drafts an appeal (reconsideration), a waiver request outline (SSA-632) and a request for a lower repayment rate.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ program: SSA|SSI|UI|SNAP|OTHER, noticeOn, amount (dollars), periodFrom, periodTo, reason, collection: withholding|bill|offset, withheldMonthly (dollars), appealDays, reportedChange: yes|no|na, reportedOn, reportedHow, appealFiledOn, waiverFiledOn, rateFiledOn }" },
      add_budget: { type: "array", items: { type: "object" }, description: "Monthly budget lines: [{ kind: income|expense, label, amount (dollars) }]" },
      draft: { type: "string", enum: ["appeal", "waiver", "rate"], description: "Draft the appeal letter, the waiver request outline, or a lower repayment rate request" } } },
    edits: true,
    guide: "overpayment handles a benefit overpayment notice: appeal vs waiver, deadlines, budget and drafts.",
    run: async (args, ctx) => {
      const O = Overpayment, steps = [];
      const dollars = (f, ks) => { if (!f) return f; const o = { ...f }; ks.forEach(k => { if (typeof o[k] === "number") o[k] = String(o[k]); }); return o; };
      const lines = Array.isArray(args.add_budget) ? args.add_budget : [];
      if (args.set || lines.length || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = O.set(caseData, dollars(args.set, ["amount", "withheldMonthly"])); if (r.error) return ctx.fail(r.error); steps.push("Updated the overpayment"); }
      for (const l of lines) { const r = O.addBudget(caseData, dollars(l, ["amount"])); if (r.error) return ctx.fail(r.error); }
      if (lines.length) steps.push(`Added ${lines.length} budget line${lines.length === 1 ? "" : "s"}`);
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftOverpaymentDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { overpayment: O.read(caseData), dates: O.dates(caseData), budget: O.budget(caseData), warnings: O.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
