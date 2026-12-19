// Agent tool for farm program paperwork, the same as Records → Farm programs (#1087)
(function () {
  AgentTools.register({
    name: "farm_programs",
    description: "Farm program paperwork with the county office (USDA FSA, NRCS, RMA, Rural Development, state agriculture): acreage reports, program sign-ups, conservation contracts (EQIP, CSP) with practices, due dates " +
      "and payments, and farm loans. Lists what's due, what the office usually asks for, and drafts a cover letter, a request for more time or a request for reconsideration.",
    parameters: { type: "object", properties: {
      set: { type: "object", description: "{ office, officeContact, farmNumber }" },
      add_program: { type: "object", description: "{ name, agency: fsa|nrcs|rma|rd|state|other, kind: report|signup|contract|loan|other, number, dueOn, status: planning|applied|approved|contract|denied|done, notes }" },
      update_program: { type: "object", description: "{ id: G1, ...same fields, fieldIds, decisionOn, appealDays (from the decision letter) }" },
      add_practice: { type: "object", description: "{ program: G1, name, dueOn, payment (dollars) }" },
      update_practice: { type: "object", description: "{ id: X1, name, dueOn, doneOn, payment }" },
      add_payment: { type: "object", description: "{ program: G1, on, amount (dollars), note }" },
      draft: { type: "object", description: "{ id: G1, which: cover|extension|reconsider, practice: X1 (for extension), reason }" } } },
    edits: true,
    guide: "farm_programs keeps a farm's USDA and state program paperwork (reports, sign-ups, contracts, practices, payments) and drafts cover letters, extension and reconsideration requests.",
    run: async (args, ctx) => {
      const F = FarmPrograms, steps = [], edits = ["set", "add_program", "update_program", "add_practice", "update_practice", "add_payment", "draft"];
      if (edits.some(k => args[k])) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const ok = (r, s) => { if (r.error) throw new Error(r.error); steps.push(s(r)); return r; };
      let added = null, drafted = null;
      try {
        if (args.set) ok(F.set(caseData, args.set), () => "Updated the office");
        if (args.add_program) added = ok(F.addProgram(caseData, args.add_program), r => `Added program ${r.program.id}`).program.id;
        if (args.update_program) { const { id, ...f } = args.update_program; ok(F.updateProgram(caseData, id, f), () => `Updated ${id}`); }
        if (args.add_practice) { const { program, ...f } = args.add_practice; ok(F.addPractice(caseData, program || added, f), r => `Added practice ${r.practice.id}`); }
        if (args.update_practice) { const { id, ...f } = args.update_practice; ok(F.updatePractice(caseData, id, f), () => `Updated ${id}`); }
        if (args.add_payment) { const { program, ...f } = args.add_payment; ok(F.addPayment(caseData, program || added, f), r => `Added payment ${r.payment.id}`); }
      } catch (err) { if (steps.length) saveCaseState(); return ctx.fail(err.message); }
      if (steps.length) saveCaseState();
      if (args.draft) { const { id, which, ...o } = args.draft; const r = draftFarmProgramDoc(id || added, which, o); if (r.error) return ctx.fail(r.error); drafted = r.title; steps.push(`Drafted "${drafted}"`); }
      const t = F.read(caseData);
      return { result: { record: t, analysis: F.analysis(caseData), warnings: F.warnings(caseData), checklists: Object.fromEntries(t.programs.map(g => [g.id, F.checklist(caseData, g.id, { docs: farmProgramDocs().length })])), added, drafted,
        note: "Dates and appeal periods come from the user's notices and letters; never assume them. Don't say whether the farm qualifies or which program to choose. Money is in cents." }, step: steps.length ? { text: steps.join("; ") } : undefined };
    }
  });
})();
