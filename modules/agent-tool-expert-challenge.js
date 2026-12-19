// Agent tool for challenging the other side's expert (#728): same factors, warnings and drafts as the window.
(function () {
  AgentTools.register({
    name: "challenge_expert",
    description: "Challenge or exclude the other side's expert witness (Daubert, Rule 702): pick their expert from Experts, mark which factors are weak (qualified, enough facts, " +
      "reliable method, applied reliably, tested, error rate, peer review, accepted, made for litigation, fit) with notes and record cites, choose exclude or limit, and draft the motion and proposed order.",
    parameters: {
      type: "object",
      properties: {
        expertId: { type: "string", description: "Their expert's id from Experts (X1…); starts or picks the challenge" },
        challengeId: { type: "string", description: "EC1…, to edit an existing challenge" },
        relief: { type: "string", enum: Object.keys(ExpertChallenge.RELIEF) },
        opinionIds: { type: "array", items: { type: "string" } },
        factors: { type: "array", items: { type: "object", properties: { id: { type: "string", enum: ExpertChallenge.FACTORS.map(f => f.id) }, answer: { type: "string", enum: ["weak", "ok", ""] }, note: { type: "string" }, cite: { type: "string" } }, required: ["id"] } },
        deadline: { type: "string", description: "YYYY-MM-DD" }, deadlineSource: { type: "string" }, filedOn: { type: "string" }, hearingOn: { type: "string" },
        outcome: { type: "string", enum: Object.keys(ExpertChallenge.OUTCOMES) },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "To keep out or limit the other side's expert, use challenge_expert: mark weak factors with record cites, then draft.",
    run: async (args, ctx) => {
      const E = ExpertChallenge;
      let id = args.challengeId || (args.expertId && (E.state(caseData).find(c => c.expertId === args.expertId) || {}).id);
      const fields = Object.fromEntries(["relief", "opinionIds", "deadline", "deadlineSource", "filedOn", "hearingOn", "outcome"].filter(k => args[k] != null).map(k => [k, args[k]]));
      const factors = Array.isArray(args.factors) ? Object.fromEntries(args.factors.filter(f => f && f.id).map(f => [f.id, Object.fromEntries(["answer", "note", "cite"].filter(k => f[k] != null).map(k => [k, f[k]]))])) : null;
      let drafted = null;
      const wants = !id && args.expertId || Object.keys(fields).length || factors || args.draft;
      if (wants) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (!id) { const r = E.add(caseData, { expertId: args.expertId }); if (r.error) return ctx.fail(r.error); id = r.challenge.id; }
        const r = E.edit(caseData, id, { ...fields, ...(factors ? { factors } : {}) }); if (r.error) return ctx.fail(r.error);
        if (args.draft) drafted = draftExpertChallenge(id);
        saveCaseState();
      }
      const o = lawPartyNameOpts();
      return { result: { theirExperts: E.theirExperts(caseData).map(x => ({ id: x.id, name: Experts.nameOf(caseData, x), field: x.field, opinions: x.opinions })),
        challenges: E.state(caseData), current: id ? { ...E.find(caseData, id), summary: E.summary(caseData, id), warnings: E.warnings(caseData, id, o) } : null,
        factors: E.FACTORS.map(f => ({ id: f.id, title: f.title, ask: f.ask })), rule: E.rule(o.law), drafted, note: "Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted: ${drafted.title}` : id ? "Updated the expert challenge" : "Checked their experts" } };
    }
  });
})();
