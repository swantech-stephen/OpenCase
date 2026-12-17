// Agent tool for changing child support (#820), the same as Child support change in the menu
(function () {
  AgentTools.register({
    name: "child_support",
    description: "Raise or lower child support after income, job loss or parenting time changed: the current order, both parents' monthly incomes then and now, parenting days, health insurance and child care, compared with the state's test for a modification (percentage difference, years since the order). Proof to gather, a petition to modify outline and a request for the child support agency to review the order.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ state: GA|FL|TX|NC|CA|US, county, role: payer|receiver, children, orderOn, orderAmount, worksheetAmount (from the state's calculator), reason, filedOn, hearingOn, reviewOn, then: { me, other, days, insurance, childCare }, now: {...} } (amounts monthly dollars, days a year)" },
      proof_done: { type: "string", description: "Mark a proof item gathered (P1, P2…)" },
      add_proof: { type: "string", description: "Another document to gather" },
      draft: { type: "string", enum: ["petition", "review"], description: "Draft the petition to modify outline or the agency review request" } } },
    edits: true,
    guide: "child_support compares a support order with changed incomes and the state's modification test, lists proof and drafts the petition or review request.",
    run: async (args, ctx) => {
      const C = ChildSupport, steps = [];
      // The tool takes dollars; the module stores cents for "then"/"now" numbers given as numbers, so pass strings
      const dollars = s => (s && typeof s === "object" ? Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === "days" ? v : String(v)])) : s);
      if (args.set || args.proof_done || args.add_proof || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const f = { ...args.set, then: dollars(args.set.then), now: dollars(args.set.now) }; for (const k of ["orderAmount", "worksheetAmount"]) if (typeof f[k] === "number") f[k] = String(f[k]); const r = C.set(caseData, f); if (r.error) return ctx.fail(r.error); steps.push("Updated the support details"); }
      if (args.proof_done) { const r = C.toggleProof(caseData, args.proof_done, true); if (r.error) return ctx.fail(r.error); steps.push(`Gathered: ${r.proof.label}`); }
      if (args.add_proof) { const r = C.addProof(caseData, args.add_proof); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.proof.label}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftChildSupportDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { support: C.read(caseData), changes: C.changes(caseData), warnings: C.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
