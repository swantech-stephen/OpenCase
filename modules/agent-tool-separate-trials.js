// Agent tool for separate trials (#753): same presets, phase plan and motion as the window.
(function () {
  AgentTools.register({
    name: "separate_trials",
    description: "Ask to split the trial into phases (bifurcate): liability before damages, punitive damages separately, or a counterclaim separately; " +
      "assign claims and witnesses to each phase, give the reasons (prejudice, confusion, saving time), and draft the motion for separate trials.",
    parameters: {
      type: "object",
      properties: {
        preset: { type: "string", enum: Object.keys(SeparateTrials.PRESETS), description: "Start (or restart) the plan from this kind of split" },
        phases: { type: "array", items: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, issues: { type: "string" }, counts: { type: "array", items: { type: "string" } }, witnesses: { type: "array", items: { type: "string" } } }, required: ["id"] } },
        reasons: { type: "object", properties: { prejudice: { type: "string" }, confusion: { type: "string" }, efficiency: { type: "string" } } },
        draft: { type: "boolean" }
      }
    },
    edits: true,
    subagents: true,
    guide: "To split the trial into phases (bifurcation), use separate_trials to build the phase plan and draft the motion.",
    run: async (args, ctx) => {
      const S = SeparateTrials, o = lawPartyOpts(), phases = Array.isArray(args.phases) ? args.phases : [];
      let drafted = null;
      if (args.preset || phases.length || args.reasons || args.draft) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        if (args.preset) { const r = S.usePreset(caseData, args.preset); if (r.error) return ctx.fail(r.error); }
        for (const p of phases) { const { id, ...f } = p; const r = S.setPhase(caseData, id, f); if (r.error) return ctx.fail(r.error); }
        if (args.reasons) S.set(caseData, { reasons: args.reasons });
        if (args.draft) { drafted = draftSeparateTrials(); if (drafted.error) return ctx.fail(drafted.error); }
        saveCaseState();
      }
      return { result: { plan: S.state(caseData), planText: S.planText(caseData), claims: (caseData.counts || []).map(x => ({ id: x.id, title: x.title })),
        witnesses: (caseData.people || []).filter(p => !p.proposed).map(p => ({ id: p.id, name: p.name, role: p.role })), drafted, warnings: S.warnings(caseData, o), note: "This is information, not legal advice." },
        step: { text: drafted ? "Drafted the motion for separate trials" : args.preset ? `Planned: ${S.PRESETS[args.preset].label}` : "Reviewed the phase plan" } };
    }
  });
})();
