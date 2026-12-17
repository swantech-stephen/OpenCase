// Agent tool for an insurance claim (#786), the same as Insurance claim in the menu
(function () {
  AgentTools.register({
    name: "insurance_claim",
    description: "Insurance claim after a car accident or property damage: the insurer, claim number, adjuster and policy limit, a log of calls with the adjuster and what they promised, offers, and a demand letter with my losses from damages.",
    parameters: { type: "object", properties: {
      insurer: { type: "string" }, whose: { type: "string", enum: ["mine", "theirs"] }, kind: { type: "string", enum: Object.keys(InsuranceClaim.KINDS) },
      claimNumber: { type: "string" }, policyNumber: { type: "string" }, adjuster: { type: "string" }, adjusterContact: { type: "string" },
      limit: { type: "string" }, lossOn: { type: "string" }, demandAmount: { type: "string" }, demandDays: { type: "number" }, demandSentOn: { type: "string" },
      contact: { type: "object", description: "{ on, how: phone|email|letter|portal|inPerson, who, said, promised, followUpOn }" },
      offer: { type: "object", description: "{ date, from: them|us, amount, terms }" },
      draft: { type: "boolean", description: "Draft the demand letter" } } },
    edits: true,
    guide: "insurance_claim keeps an insurance claim, the adjuster log and offers, and drafts a demand letter from damages.",
    run: async (args, ctx) => {
      const fields = ["insurer", "whose", "kind", "claimNumber", "policyNumber", "adjuster", "adjusterContact", "limit", "lossOn", "demandAmount", "demandDays", "demandSentOn"].filter(k => args[k] !== undefined);
      if (fields.length || args.contact || args.offer || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (fields.length) { const r = InsuranceClaim.set(caseData, Object.fromEntries(fields.map(k => [k, args[k]]))); if (r.error) return ctx.fail(r.error); }
      if (args.contact) { const r = InsuranceClaim.logContact(caseData, args.contact); if (r.error) return ctx.fail(r.error); }
      if (args.offer) { const r = logInsuranceOffer(args.offer); if (r.error) return ctx.fail(r.error); }
      if (fields.length || args.contact || args.offer) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftInsuranceDemand(); if (r.error) return ctx.fail(r.error); drafted = r.title; }
      const dmg = InsuranceClaim.damages(caseData);
      return { result: { claim: InsuranceClaim.read(caseData), losses: InsuranceClaim.money(dmg.principal), demandDue: InsuranceClaim.demandDue(InsuranceClaim.read(caseData)), warnings: InsuranceClaim.warnings(caseData), drafted },
        step: drafted ? { text: `Drafted "${drafted}"` } : args.contact ? { text: "Logged the insurer contact" } : args.offer ? { text: "Logged the offer" } : fields.length ? { text: "Updated the insurance claim" } : undefined };
    }
  });
})();
