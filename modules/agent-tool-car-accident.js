// Agent tool for car accident property damage (#855), the same as Car accident damage in the menu
(function () {
  AgentTools.register({
    name: "car_accident",
    description: "Car accident or wreck: another driver hit my car, rear-ended me, or damaged my vehicle and their insurance won't pay or is slow. Records the crash, police report, the other driver and both insurers, witnesses, " +
      "damages (repair estimate, rental or loss of use, towing, diminished value, deductible, total loss), the time limit to sue for property damage in the state, and the demand. Drafts a claim letter to the other insurer, " +
      "a demand letter with the damages table, and a small claims statement of claim.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ date, state (two letters), place, reportNumber, policeAgency, otherDriver, otherPlate, otherInsurer, otherClaimNumber, otherAdjuster, myInsurer, myClaimNumber, collision, uninsured, injured (true/false), claimFiledOn, demandSentOn, demandDays, status: open|offered|denied|paid, offer (dollars), notes }" },
      add_damages: { type: "array", items: { type: "object" }, description: "[{ kind: repair|rental|towing|diminished|deductible|total|property|other, amount (dollars), note }]" },
      add_witnesses: { type: "array", items: { type: "object" }, description: "[{ name, contact, note }]" },
      draft: { type: "string", enum: ["claim", "demand", "smallclaims"], description: "Draft the claim letter to the other insurer, the demand letter or the small claims statement of claim" } } },
    edits: true,
    guide: "car_accident handles damage to a car from another driver: insurers, damages, the time limit, a demand and small claims.",
    run: async (args, ctx) => {
      const C = CarAccident, steps = [];
      if (args.set || args.add_damages || args.add_witnesses || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const s = { ...args.set }; ["offer", "demandDays"].forEach(k => { if (typeof s[k] === "number") s[k] = String(s[k]); });
        const r = C.set(caseData, s); if (r.error) return ctx.fail(r.error); steps.push("Updated the car accident record");
      }
      for (const x of args.add_damages || []) { const r = C.addDamage(caseData, { ...x, amount: x.amount == null ? "" : String(x.amount) }); if (r.error) return ctx.fail(r.error); }
      if (args.add_damages?.length) steps.push(`Added ${args.add_damages.length} damage item${args.add_damages.length === 1 ? "" : "s"}`);
      for (const x of args.add_witnesses || []) { const r = C.addWitness(caseData, x); if (r.error) return ctx.fail(r.error); }
      if (args.add_witnesses?.length) steps.push(`Added ${args.add_witnesses.length} witness${args.add_witnesses.length === 1 ? "" : "es"}`);
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftCarAccidentDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: C.read(caseData), totals: C.totals(caseData), dates: C.dates(caseData), warnings: C.warnings(caseData), drafted, note: "Amounts are in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
