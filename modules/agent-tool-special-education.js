// Agent tool for special education (#837), the same as Special education in the menu
(function () {
  AgentTools.register({
    name: "special_education",
    description: "Special education for a child at school: IEP, 504 plan, evaluation for a learning disability, ADHD or autism, the school refusing services or not following the IEP, educational records, IEP meeting, independent evaluation, state complaint, due process or an Office for Civil Rights complaint. Records the child, school and dated requests; counts the evaluation, records, annual review and complaint deadlines; keeps a log of meetings and calls; drafts an evaluation request, a records request, a meeting request, a disagreement letter and a complaint outline.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ state: GA|FL|TX|CA|NC|US, child, grade, school, district, concerns, plan: none|iep|504, evalRequestedOn, consentOn, evalDays, recordsAskedOn, meetingAskedOn, lastIepOn, lastEvalOn, decisionOn, disagreedOn }" },
      add_log: { type: "array", items: { type: "object" }, description: "[{ date, kind: meeting|call|email|letter|decision, note }]" },
      draft: { type: "string", enum: ["eval", "records", "meeting", "disagree", "complaint"], description: "Draft the evaluation request, records request, meeting request, disagreement letter or complaint outline" } } },
    edits: true,
    guide: "special_education handles IEP and 504 requests, school deadlines and disputes for a child.",
    run: async (args, ctx) => {
      const S = SpecialEducation, steps = [];
      if (args.set || args.add_log || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = S.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the child's record"); }
      for (const x of args.add_log || []) { const r = S.addLog(caseData, x); if (r.error) return ctx.fail(r.error); }
      if (args.add_log?.length) steps.push(`Logged ${args.add_log.length} entr${args.add_log.length === 1 ? "y" : "ies"}`);
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftSpecialEdDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { child: S.read(caseData), dates: S.dates(caseData), warnings: S.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
