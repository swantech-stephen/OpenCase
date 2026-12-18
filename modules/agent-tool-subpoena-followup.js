// Agent tool for subpoena follow-up (#759), the same as Subpoenas → Follow up
(function () {
  AgentTools.register({
    name: "subpoena_followup",
    description: "Follow up when a person or company outside the case ignored or never responded to, objected to or only partly answered my subpoena for records: next steps, what's still missing, a letter, and a motion to compel compliance with the subpoena. Without an id, lists the subpoenas that need follow-up.",
    parameters: { type: "object", properties: {
      id: { type: "string", description: "Subpoena id, e.g. SP1" },
      missing: { type: "array", items: { type: "string" }, description: "Items still missing" },
      objectedOn: { type: "string" }, letterOn: { type: "string" }, conferredOn: { type: "string" }, motionOn: { type: "string" }, orderOn: { type: "string" },
      theirAnswer: { type: "string", description: "What they said or objected" },
      draft: { type: "string", enum: ["letter", "motion"], description: "Draft the letter or the motion to compel" } } },
    edits: true,
    guide: "subpoena_followup handles a subpoena that was ignored or objected to: steps, letter, motion to compel compliance.",
    run: async (args, ctx) => {
      const o = sfOpts();
      if (!args.id) return { result: { needing: SubpoenaFollowup.needing(caseData, o).map(p => ({ id: p.id, recipient: p.recipient, state: p.state, missing: p.missing })) } };
      const fields = {};
      ["missing", "objectedOn", "letterOn", "conferredOn", "motionOn", "orderOn", "theirAnswer"].forEach(k => { if (args[k] !== undefined && args[k] !== "") fields[k] = args[k]; });
      if (Object.keys(fields).length || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (Object.keys(fields).length) { const r = SubpoenaFollowup.set(caseData, args.id, fields); if (r.error) return ctx.fail(r.error); saveCaseState(); }
      let drafted = null;
      if (args.draft) { const r = draftSubpoenaFollowup(args.id, args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; }
      const p = SubpoenaFollowup.plan(caseData, args.id, o);
      if (p.error) return ctx.fail(p.error);
      return { result: { ...p, drafted }, step: drafted ? { text: `Drafted "${drafted}"` } : Object.keys(fields).length ? { text: `Updated the follow-up on ${p.id}` } : undefined };
    }
  });
})();
