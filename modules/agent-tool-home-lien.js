// Agent tool for a mechanic's lien on my home, the same as Lien on my home in the menu (#923)
(function () {
  AgentTools.register({
    name: "home_lien",
    description: "A contractor, subcontractor or supplier recorded a mechanic's lien (construction lien) on my house or home. " +
      "Records the lien, the last day of work and the recording date, works out the last day to record and the last day for them to sue to enforce it (CA, FL, GA and NY built in; other states from numbers I enter), " +
      "records my payments and lien waivers, flags a late or expired lien, and drafts a demand to release the lien and a request to my contractor for lien waivers.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ claimant, role: contractor|sub|supplier|other, address, amount (dollars), state, singleFamily (true/false), lastWorkOn, recordedOn, suedOn, releaseAskedOn, prelimNotice: yes|no, recordDays, enforceDays, notes }" },
      add_payments: { type: "array", items: { type: "object" }, description: "[{ date: YYYY-MM-DD, to, amount (dollars), waiver: none|conditional|unconditional }]" },
      remove: { type: "string", description: "id of a payment" },
      draft: { type: "string", enum: ["release", "waivers"] } } },
    edits: true,
    guide: "home_lien handles a mechanic's or construction lien on a home: the record and sue-by dates, payments, waivers and drafts.",
    run: async (args, ctx) => {
      const H = HomeLien, steps = [];
      if (args.set || args.add_payments || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = H.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the lien"); }
      for (const x of Array.isArray(args.add_payments) ? args.add_payments : []) { const r = H.addPayment(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_payments?.length) steps.push(`Added ${args.add_payments.length} payment${args.add_payments.length === 1 ? "" : "s"}`);
      if (args.remove) { const r = H.removePayment(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed a payment"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftHomeLienDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: H.read(caseData), dates: H.dates(caseData), payments: H.payments(caseData), warnings: H.warnings(caseData), drafted, note: "Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
