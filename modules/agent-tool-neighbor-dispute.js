// Agent tool for a neighbor dispute (#829), the same as Neighbor dispute in the menu
(function () {
  AgentTools.register({
    name: "neighbor_dispute",
    description: "Neighbor dispute: a neighbor's tree fell on my house or car, a fence over the property line, water draining onto my yard, loud music or noise from next door, barking dogs, something built over the line. Records the problem, the neighbor, survey and HOA, a log of each incident and the damage with estimates; lists points to check; computes the time limit for property damage; drafts a friendly first letter, a demand, a request for mediation and a small claims outline.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ kind: tree|fence|water|noise|animal|encroachment|other, state: GA|FL|AL|SC|TN|CA|NC|VA|TX|US, neighbor, neighborAddress, description, startedOn, damageOn, survey: yes|no|ordered, hoa: yes|no, ordinance, letterSentOn, demandSentOn, replyDays, mediationOn, filedOn }" },
      add_incident: { type: "object", description: "{ on, time, what, proof }" },
      add_damage: { type: "object", description: "{ label, amount (dollars), source }" },
      draft: { type: "string", enum: ["letter", "demand", "mediation", "court"], description: "Draft the friendly first letter, a demand, a mediation request, or the small claims outline" } } },
    edits: true,
    guide: "neighbor_dispute tracks a neighbor problem (tree, fence, water, noise): log, damage, time limit and letters.",
    run: async (args, ctx) => {
      const N = NeighborDispute, steps = [];
      if (args.set || args.add_incident || args.add_damage || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = N.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the dispute"); }
      if (args.add_incident) { const r = N.addIncident(caseData, args.add_incident); if (r.error) return ctx.fail(r.error); steps.push(`Logged ${r.incident.on}`); }
      if (args.add_damage) { const f = typeof args.add_damage.amount === "number" ? { ...args.add_damage, amount: String(args.add_damage.amount) } : args.add_damage; const r = N.addDamage(caseData, f); if (r.error) return ctx.fail(r.error); steps.push(`Added ${r.damage.label} ${N.money(r.damage.amount)}`); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftNeighborDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { dispute: N.read(caseData), total: N.total(caseData), dates: N.dates(caseData), warnings: N.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
