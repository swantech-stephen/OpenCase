// Agent tool for defending a debt collection suit (#775), the same as Sued over a debt in the menu
(function () {
  AgentTools.register({
    name: "debt_defense",
    description: "Sued over a debt, credit card or loan by a debt collector or debt buyer: who owns the account (standing, bill of sale, assignment), the statute of limitations from the last payment, " +
      "whether the amount is itemized, defenses to consider, the dispute (validation) letter, requests for their papers, and the defenses for the answer.",
    parameters: { type: "object", properties: {
      plaintiff: { type: "string" }, originalCreditor: { type: "string" }, buyer: { type: "boolean", description: "The plaintiff bought the debt" },
      account: { type: "string", description: "Last 4 digits only" }, kind: { type: "string", enum: Object.keys(DebtDefense.KINDS) },
      claimed: { type: "string" }, principal: { type: "string" }, interest: { type: "string" }, fees: { type: "string" },
      lastPaymentOn: { type: "string" }, chargeOffOn: { type: "string" }, firstNoticeOn: { type: "string" }, disputeSentOn: { type: "string" }, suedOn: { type: "string" },
      papers: { type: "object", description: `{ ${Object.keys(DebtDefense.PAPERS).join("|")}: true } for papers they've shown` },
      draft: { type: "string", enum: ["dispute", "requests", "defenses"] } } },
    edits: true,
    guide: "When someone is sued over a debt or credit card, use debt_defense; the answer deadline matters most.",
    run: async (args, ctx) => {
      const keys = ["plaintiff", "originalCreditor", "buyer", "account", "kind", "claimed", "principal", "interest", "fees", "lastPaymentOn", "chargeOffOn", "firstNoticeOn", "disputeSentOn", "suedOn", "papers"];
      const fields = Object.fromEntries(keys.filter(k => args[k] !== undefined).map(k => [k, args[k]]));
      if (Object.keys(fields).length || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (Object.keys(fields).length) { const r = DebtDefense.set(caseData, fields); if (r.error) return ctx.fail(r.error); saveCaseState(); }
      let drafted = null;
      if (args.draft) { const r = draftDebtDefense(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; }
      const DD = DebtDefense, law = docLawId();
      return { result: { debt: DD.read(caseData), timeLimit: DD.timeLimit(caseData, { law }), amount: DD.amount(caseData), standing: DD.standing(caseData),
        defenses: DD.defenses(caseData, { law }), checklist: DD.checklist(caseData, { law }), warnings: DD.warnings(caseData, { law }), drafted },
        step: drafted ? { text: `Drafted "${drafted}"` } : Object.keys(fields).length ? { text: "Updated the debt case" } : undefined };
    }
  });
})();
