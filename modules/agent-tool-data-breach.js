// Agent tool for a data breach notice, the same as Data breach notice in the menu (#938)
(function () {
  AgentTools.register({
    name: "data_breach",
    description: "A data breach notice: a company says my Social Security number, card, bank, health information, password or other data was exposed or hacked. " +
      "Records each breach and what data, lists the steps for that data (credit freeze, fraud alert, IRS Identity Protection PIN, new card, passwords), tracks free monitoring and settlement claim, opt-out and objection dates, logs losses and hours spent, and drafts a letter to the company and a losses summary.",
    parameters: { type: "object", properties: {
      add_breaches: { type: "array", items: { type: "object" }, description: "[{ company, noticeOn, breachOn, data: [ssn|dob|license|card|bank|health|login|contact], enrollBy, enrolledOn, claimBy, optOutBy, objectBy }]" },
      update_breach: { type: "object", description: "{ id, ...fields to change }" },
      remove_breach: { type: "string" },
      steps: { type: "object", description: "{ freeze|alert|ippin|reports|card|bank|passwords|twoStep|eob|dmv|phishing: YYYY-MM-DD done, or \"\" }" },
      add_harm: { type: "array", items: { type: "object" }, description: "[{ date, what, amount (dollars), hours, breachId }]" },
      remove_harm: { type: "string" },
      draft: { type: "string", enum: ["request", "harm"] },
      breach_id: { type: "string", description: "Which breach to draft for (the first if left out)" } } },
    edits: true,
    guide: "data_breach tracks a breach notice: the data exposed, the steps to take, monitoring and settlement dates, losses and time, and drafts.",
    run: async (args, ctx) => {
      const D = DataBreach, steps = [];
      if (args.add_breaches || args.update_breach || args.remove_breach || args.steps || args.add_harm || args.remove_harm || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      for (const b of Array.isArray(args.add_breaches) ? args.add_breaches : []) { const r = D.addBreach(caseData, b || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_breaches?.length) steps.push(`Added ${args.add_breaches.length} breach${args.add_breaches.length === 1 ? "" : "es"}`);
      if (args.update_breach) { const { id, ...f } = args.update_breach; const r = D.updateBreach(caseData, id, f); if (r.error) return ctx.fail(r.error); steps.push("Updated a breach"); }
      if (args.remove_breach) { const r = D.removeBreach(caseData, args.remove_breach); if (r.error) return ctx.fail(r.error); steps.push("Removed a breach"); }
      for (const [k, v] of Object.entries(args.steps && typeof args.steps === "object" ? args.steps : {})) { const r = D.setStep(caseData, k, v); if (r.error) return ctx.fail(r.error); }
      if (args.steps) steps.push("Updated the steps");
      for (const h of Array.isArray(args.add_harm) ? args.add_harm : []) { const r = D.addHarm(caseData, h || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_harm?.length) steps.push(`Logged ${args.add_harm.length} entr${args.add_harm.length === 1 ? "y" : "ies"}`);
      if (args.remove_harm) { const r = D.removeHarm(caseData, args.remove_harm); if (r.error) return ctx.fail(r.error); steps.push("Removed an entry"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftDataBreachDoc(args.draft, args.breach_id || ""); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: D.read(caseData), steps: D.stepsFor(caseData), dates: D.dates(caseData), totals: D.totals(caseData), warnings: D.warnings(caseData), drafted, note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
