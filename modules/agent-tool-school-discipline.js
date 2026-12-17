// Agent tool for school discipline (#861), the same as School discipline in the menu
(function () {
  AgentTools.register({
    name: "school_discipline",
    description: "School discipline: my child was suspended, expelled or sent to an alternative school; a disciplinary hearing at school. Records the charge, the hearing and the decision, " +
      "lists the student's due process rights, the manifestation determination review for a student with an IEP or 504 plan, and the appeal date. Drafts a request for the evidence, a request to postpone, the student's statement and an appeal to the school board.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ action: shortSuspension|longSuspension|expulsion|alternative, student, school, district, grade, plan: iep|504|suspected, incident, charge, codeSection, decider, incidentOn, noticeOn, removalOn, daysOut, hearingOn, recordsAskedOn, evidenceAskedOn, mdrOn, mdrResult: yes|no, decisionOn, result: upheld|reduced|reversed, appealDays, appealFiledOn, notes }" },
      draft: { type: "string", enum: ["evidence", "postpone", "statement", "appeal"], description: "Draft the evidence request, a request to postpone, the student's statement or the appeal" } } },
    edits: true,
    guide: "school_discipline handles suspensions, expulsions and school discipline hearings. Evaluations, IEPs and 504 plans themselves are special_education.",
    run: async (args, ctx) => {
      const S = SchoolDiscipline, steps = [];
      if (args.set || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) {
        const f = { ...args.set }; ["daysOut", "appealDays"].forEach(k => { if (k in f) f[k] = String(f[k]); });
        const r = S.set(caseData, f); if (r.error) return ctx.fail(r.error); steps.push("Updated the school discipline record"); saveCaseState();
      }
      let drafted = null;
      if (args.draft) { const r = draftSchoolDisciplineDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: S.read(caseData), dates: S.dates(caseData), warnings: S.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
