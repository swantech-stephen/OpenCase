// Agent tool for premises and dog-bite injury (#891), the same as Slip and fall or dog bite in the menu
(function () {
  AgentTools.register({
    name: "premises_injury",
    description: "Slip and fall, trip and fall, or dog bite: someone hurt on another person's or a business's property (wet floor, broken stairs, poor lighting) or bitten or attacked by a dog, claiming against the owner or the owner's insurance (premises liability). " +
      "Records what happened, the hazard or the dog and its owner, animal control and incident reports, the owner and insurer, medical bills, lost wages and other losses, witnesses, the state's dog-bite rule and the time limit to sue for personal injury. " +
      "Drafts a notice of claim, a request to keep the video, and a demand letter.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ kind: fall|dog|other, date, state (two letters), place, owner, ownerKind: private|business|government, hazard, dogOwner, dogDescription, animalControlNumber, vaccinated: yes|no|unknown, reportNumber, insurer, claimNumber, adjuster, demandSentOn, demandDays, status: open|offered|denied|paid, offer (dollars), notes }" },
      add_losses: { type: "array", items: { type: "object" }, description: "[{ kind: medical|future|wages|property|travel|other, amount (dollars), note }]" },
      add_witnesses: { type: "array", items: { type: "object" }, description: "[{ name, contact, note }]" },
      remove: { type: "object", description: "{ list: losses|witnesses, id }" },
      draft: { type: "string", enum: ["notice", "preserve", "demand"], description: "Draft the notice of claim, the request to keep video and records, or the demand letter" } } },
    edits: true,
    guide: "premises_injury handles slip and fall and dog bite injuries: the owner's insurer, losses, the dog-bite rule, the time limit and a demand. Car crashes are car_accident.",
    run: async (args, ctx) => {
      const P = PremisesInjury, steps = [];
      if (args.set || args.add_losses || args.add_witnesses || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const s = { ...args.set }; ["offer", "demandDays"].forEach(k => { if (typeof s[k] === "number") s[k] = String(s[k]); });
        const r = P.set(caseData, s); if (r.error) return ctx.fail(r.error); steps.push("Updated the injury record");
      }
      for (const x of args.add_losses || []) { const r = P.addLoss(caseData, { ...x, amount: x && x.amount != null ? String(x.amount) : "" }); if (r.error) return ctx.fail(r.error); }
      if (args.add_losses?.length) steps.push(`Added ${args.add_losses.length} loss${args.add_losses.length === 1 ? "" : "es"}`);
      for (const x of args.add_witnesses || []) { const r = P.addWitness(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_witnesses?.length) steps.push(`Added ${args.add_witnesses.length} witness${args.add_witnesses.length === 1 ? "" : "es"}`);
      if (args.remove) { const r = P.remove(caseData, args.remove.list, args.remove.id); if (r.error) return ctx.fail(r.error); steps.push("Removed an item"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftPremisesInjuryDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: P.read(caseData), totals: P.totals(caseData), dates: P.dates(caseData), dogRule: P.dogRule(caseData), warnings: P.warnings(caseData), drafted, note: "Amounts are in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
