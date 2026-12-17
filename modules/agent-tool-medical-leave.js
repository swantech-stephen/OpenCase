// Agent tool for medical leave denied or fired for taking leave (FMLA, pregnancy accommodation), the same as
// Medical leave or pregnancy accommodation in the menu (#921)
(function () {
  AgentTools.register({
    name: "medical_leave",
    description: "My employer denied medical leave (FMLA), family leave, leave for a new baby, or a pregnancy accommodation, or fired me for taking leave. " +
      "Checks FMLA eligibility (50 employees within 75 miles, 12 months, 1,250 hours), logs leave taken against the 12 weeks, tracks the employer's notice and the medical certification due date, " +
      "and the time limits; drafts a leave request, a certification cover letter and a Department of Labor complaint summary.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ employer, state, reason: own|family|baby|military|exigency|pregnancy, employees (number), nearby (true/false), hiredOn, hours (last 12 months), requestedOn, noticeOn, certAskedOn, certSentOn, deniedOn, firedOn, notes }" },
      add_leave: { type: "array", items: { type: "object" }, description: "[{ from: YYYY-MM-DD, to: YYYY-MM-DD, days (work days; optional), note }]" },
      remove: { type: "string", description: "id of a leave entry" },
      draft: { type: "string", enum: ["request", "cert", "whd"] } } },
    edits: true,
    guide: "medical_leave handles FMLA leave denied or firing for leave, and pregnancy accommodation: eligibility, the leave log, dates and drafts.",
    run: async (args, ctx) => {
      const M = MedicalLeave, steps = [];
      if (args.set || args.add_leave || args.remove || args.draft) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      if (args.set) { const r = M.set(caseData, args.set); if (r.error) return ctx.fail(r.error); steps.push("Updated the job details"); }
      for (const x of Array.isArray(args.add_leave) ? args.add_leave : []) { const r = M.addLeave(caseData, x || {}); if (r.error) return ctx.fail(r.error); }
      if (args.add_leave?.length) steps.push(`Added ${args.add_leave.length} leave entr${args.add_leave.length === 1 ? "y" : "ies"}`);
      if (args.remove) { const r = M.removeLeave(caseData, args.remove); if (r.error) return ctx.fail(r.error); steps.push("Removed a leave entry"); }
      if (steps.length) saveCaseState();
      let drafted = null;
      if (args.draft) { const r = draftMedicalLeaveDoc(args.draft); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      return { result: { record: M.read(caseData), eligibility: M.eligibility(caseData), used: M.used(caseData), dates: M.dates(caseData), warnings: M.warnings(caseData), drafted }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
