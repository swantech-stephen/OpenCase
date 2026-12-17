// Agent tool for paternity (#889), the same as Paternity in the menu
(function () {
  AgentTools.register({
    name: "paternity",
    description: "Paternity (parentage): establishing who a child's legal father is, or answering a paternity case. Acknowledgment of paternity and the 60 days to rescind, genetic DNA testing, " +
      "the child support agency, the response deadline, the order and the birth certificate; drafts a petition worksheet, a request for genetic testing and a letter to the child support agency.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ role: mother|father|alleged|other, child, childBorn, otherParent, married: yes|no, acknowledged: yes|no|unsure, acknowledgedOn, filedOn, servedOn, testOn, testResult: match|excluded|pending, hearingOn, orderOn, agencyCase, notes }" },
      done: { type: "array", items: { type: "string" }, description: "Steps finished: agency, petition, service, response, test, hearing, order, birth, custody" },
      draft: { type: "string", enum: ["petition", "test", "agency"], description: "Draft the petition worksheet, the request for genetic testing or the letter to the child support agency" } } },
    edits: true,
    guide: "paternity handles establishing or disputing parentage. Custody schedules after that are parenting_plan; support amounts are child_support.",
    run: async (args, ctx) => {
      const P = Paternity, steps = [];
      if (args.set || args.done || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = P.set(caseData, { ...args.set }); if (r.error) return ctx.fail(r.error); steps.push("Updated the paternity record"); }
      for (const s of Array.isArray(args.done) ? args.done : []) { const r = P.check(caseData, s, true); if (r.error) return ctx.fail(r.error); }
      if (Array.isArray(args.done) && args.done.length) steps.push(`Checked off ${args.done.length} step${args.done.length === 1 ? "" : "s"}`);
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftPaternityDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: P.read(caseData), steps: P.steps(caseData), state: P.state(caseData), dates: P.dates(caseData), warnings: P.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
