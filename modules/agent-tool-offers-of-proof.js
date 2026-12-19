// Agent tool for preserving errors at trial (#733): the same review of the trial log and offers of proof as the window.
(function () {
  AgentTools.register({
    name: "offer_of_proof",
    description: "Preserve trial errors for appeal: review objections and excluded exhibits from the live trial log (which need an offer of proof, a ruling, or a curative instruction), " +
      "and build an offer of proof when the judge kept evidence out (sustained a hearsay or other objection so a witness couldn't answer, or excluded an exhibit): the blocked question or exhibit, what it would have shown, why it matters and is admissible, a script and a written proffer.",
    parameters: {
      type: "object",
      properties: {
        startFrom: { type: "string", description: "A review row's source (note:… or exhibit:…) to start an offer from" },
        offerId: { type: "string", description: "OP1…, to edit" },
        kind: { type: "string", enum: Object.keys(OffersOfProof.KINDS) }, witness: { type: "string", description: "Person id" },
        question: { type: "string" }, answer: { type: "string" }, exhibit: { type: "string" }, relevance: { type: "string" }, admissible: { type: "string" },
        madeOn: { type: "string", description: "YYYY-MM-DD" }, how: { type: "string", enum: Object.keys(OffersOfProof.HOW) },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "When the judge kept evidence out at trial, use offer_of_proof to put on the record what it would have been.",
    run: async (args, ctx) => {
      const P = OffersOfProof;
      const fields = Object.fromEntries(["kind", "witness", "question", "answer", "exhibit", "relevance", "admissible", "madeOn", "how"].filter(k => args[k] != null).map(k => [k, args[k]]));
      let id = args.offerId || "", drafted = null;
      if (args.startFrom || id || Object.keys(fields).length || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (args.startFrom) { const r = P.startFrom(caseData, args.startFrom); if (r.error) return ctx.fail(r.error); id = r.offer.id; }
        else if (!id) id = P.add(caseData, {}).offer.id;
        const r = P.edit(caseData, id, fields); if (r.error) return ctx.fail(r.error);
        if (args.draft) drafted = draftOfferOfProof(id);
        saveCaseState();
      }
      return { result: { review: P.review(caseData), counts: P.counts(caseData), offers: P.state(caseData),
        current: id ? { ...P.find(caseData, id), script: P.scriptText(caseData, id), warnings: P.warnings(caseData, id) } : null, rule: P.rule(lawPartyNameOpts().law), drafted,
        note: "This is information, not legal advice." },
        step: { text: drafted ? `Drafted: ${drafted.title}` : id ? `Worked on offer of proof ${id}` : "Reviewed the trial record for preserved errors" } };
    }
  });
})();
