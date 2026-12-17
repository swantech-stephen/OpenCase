// Agent tool for an auto repair shop dispute, the same as Auto repair shop dispute in the menu (#912)
(function () {
  AgentTools.register({
    name: "auto_repair",
    description: "Auto repair shop or mechanic dispute: charged more than the estimate, work I didn't approve, work not done or done badly, won't return old parts, or the shop is holding my car until I pay. " +
      "Records the shop, the estimate, each charge and whether it was approved, payment and contacts; totals what's over the estimate or unapproved; drafts a dispute letter, a request for the invoice and old parts, and a complaint.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ shop, address, state, car, estimate (dollars), estimateWritten (true/false), estimateOn, paidBy: card|cash|check|other, paidOn, paidUnderProtest, carHeld, demandSentOn, demandDays, problems: [overcharge|unauthorized|notdone|poor|parts|held|damage|other], notes }" },
      add_lines: { type: "array", items: { type: "object" }, description: "Charges on the invoice: [{ desc, amount (dollars), approved: written|verbal|none, approvedOn }]" },
      add_events: { type: "array", items: { type: "object" }, description: "[{ date: YYYY-MM-DD, kind: call|visit|letter|email|other, who, said }]" },
      remove: { type: "string", description: "id of a charge or contact" },
      draft: { type: "string", enum: ["dispute", "parts", "complaint"] } } },
    edits: true,
    guide: "auto_repair handles a dispute with a repair shop or mechanic: estimate, charges and approvals, contacts and drafts.",
    run: async (args, ctx) => {
      const A = AutoRepair, steps = [];
      if (args.set || args.add_lines || args.add_events || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const s = { ...args.set }; ["estimate", "demandDays"].forEach(k => { if (typeof s[k] === "number") s[k] = String(s[k]); }); const r = A.set(caseData, s); if (r.error) return ctx.fail(r.error); steps.push("Updated the repair"); }
      for (const x of Array.isArray(args.add_lines) ? args.add_lines : []) { const f = { ...(x || {}) }; if (typeof f.amount === "number") f.amount = String(f.amount); const r = A.addLine(caseData, f); if (r.error) return ctx.fail(r.error); }
      if (args.add_lines?.length) steps.push(`Added ${args.add_lines.length} charge${args.add_lines.length === 1 ? "" : "s"}`);
      for (const x of Array.isArray(args.add_events) ? args.add_events : []) { const r = A.addEvent(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_events?.length) steps.push(`Added ${args.add_events.length} contact${args.add_events.length === 1 ? "" : "s"}`);
      if (args.remove) { const r = A.remove(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed an entry"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftAutoRepairDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: A.read(caseData), totals: A.totals(caseData), dates: A.dates(caseData), warnings: A.warnings(caseData), drafted, note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
