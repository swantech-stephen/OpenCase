// Agent tools: service another way (#554), the same as Motions & trial -> Serve them another way.
AgentTools.register({
  name: "service_diligence",
  description: "Check the tries to serve the other side (process server attempts, address searches): whether they look diligent enough to ask the court for service by publication, email or posting, what's missing, and the service deadline.",
  parameters: { type: "object", properties: { party: { type: "string", description: "Who is being served (default: the first party on the other side)" } } },
  edits: false,
  guide: "service_diligence: are the tries to serve diligent enough to ask for service another way; what's missing",
  run: async (args, ctx) => {
    const party = String(args.party || "") || AltService.parties(ctx.caseData)[0] || "";
    const d = AltService.diligence(ctx.caseData, party);
    const law = AltService.lawFor(ctx.caseData);
    return {
      result: { party, served: d.served, attempts: d.attempts, searches: d.searches, checks: d.checks, ready: d.ready, deadline: AltService.deadlineEntries(ctx.caseData).find(e => e.title.includes(party)) || null, rule: law ? law.deadline : "", note: AltService.CHECK },
      step: `Service tries for ${party || "the other side"}: ${d.attempts.length}, ${d.ready ? "looks diligent" : "not enough yet"}`
    };
  }
});

AgentTools.register({
  name: "log_service_attempt",
  description: "Log a try to serve the other side (date, time, address, who tried, what happened) or a search for their address, or draft the motion to serve them another way (publication, email, posting) with the declaration of diligence and a proposed order.",
  parameters: {
    type: "object",
    properties: {
      party: { type: "string" },
      attempt: { type: "object", properties: { on: { type: "string" }, time: { type: "string", description: "HH:MM, 24-hour" }, where: { type: "string" }, by: { type: "string" }, result: { type: "string", enum: AltService.RESULTS.map(r => r.id) }, note: { type: "string" } } },
      search: { type: "object", properties: { what: { type: "string" }, on: { type: "string" }, found: { type: "string" } } },
      complaint_filed_on: { type: "string" },
      draft: { type: "string", enum: AltService.METHODS.map(m => m.id), description: "Draft the motion asking to serve this way" }
    }
  },
  edits: true,
  guide: "log_service_attempt: log a try to serve or an address search; draft the motion to serve another way",
  run: async (args, ctx) => {
    { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
    const party = String(args.party || "") || AltService.parties(ctx.caseData)[0] || "";
    const done = [];
    if (args.complaint_filed_on) { changeAltService("set", { complaintFiledOn: args.complaint_filed_on }); done.push("filing date"); }
    if (args.attempt) { const r = changeAltService("addAttempt", { ...args.attempt, party }); if (r.error) return ctx.fail(r.error); done.push(`try ${r.attempt.id}`); }
    if (args.search) { const r = changeAltService("addSearch", { ...args.search, party }); if (r.error) return ctx.fail(r.error); done.push(`search ${r.search.id}`); }
    let drafted = null;
    if (args.draft) { const r = draftAltServiceMotion({ party, method: args.draft }); if (r.error) return ctx.fail(r.error); drafted = [r.motion.title, r.declaration.title, r.proposedOrder.title]; done.push("drafts"); }
    if (!done.length) return ctx.fail("Give an attempt, a search, complaint_filed_on or draft.");
    const d = AltService.diligence(ctx.caseData, party);
    return { result: { party, done, drafted, ready: d.ready, missing: d.checks.filter(c => !c.ok).map(c => c.text) }, step: `Service: ${done.join(", ")}` };
  }
});
