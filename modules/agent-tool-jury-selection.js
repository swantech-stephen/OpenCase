// Agent tools for Motions & trial → Jury selection (open-jury-selection.js): read the seat chart, add voir dire
// questions, and record a juror's name, notes, answers and strike. Each calls the same functions as the screen.
(function () {
  AgentTools.register({
    name: "jury_selection_status",
    description: "Reads the jury selection seat chart: voir dire questions, each seat's name, notes, answers and strike with reason, and the warnings (too many strikes, missing or unlawful strike reasons).",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "jury_selection_status reads the voir dire seat chart and its Batson warnings.",
    run: async () => {
      const s = JurySelection.summary(caseData);
      return { result: s, step: { text: `Read the seat chart: ${s.questions.length} questions, ${s.jurors.filter(j => j.strike !== "Not struck").length} strikes, ${s.warnings.length} warnings` } };
    }
  });

  AgentTools.register({
    name: "add_voir_dire_questions",
    description: "Adds voir dire questions to Jury selection. Give questions (each with text and why), and/or from_mock_trial: true for ones built from the latest mock trial's weak points, and/or standard: true for the standard set. Duplicates are skipped.",
    parameters: {
      type: "object",
      properties: {
        questions: { type: "array", items: { type: "object", properties: { text: { type: "string" }, why: { type: "string" } }, required: ["text"] } },
        from_mock_trial: { type: "boolean" },
        standard: { type: "boolean" }
      }
    },
    edits: true,
    guide: "add_voir_dire_questions adds questions to the seat chart; never ask about race, religion or other protected traits.",
    run: async (args, ctx) => {
      const claim = ctx.claimEdit();
      if (claim && claim.error) return ctx.fail(claim.error);
      const added = [
        ...(args.standard ? JurySelection.addQuestions(caseData, JurySelection.STANDARD, "standard") : []),
        ...(args.from_mock_trial ? JurySelection.addQuestions(caseData, JurySelection.fromMockTrial(caseData), "mock trial") : []),
        ...JurySelection.addQuestions(caseData, args.questions || [], "agent")
      ];
      if (added.length) saveCaseState();
      return { result: { added: added.map(q => `${q.id}: ${q.text}`) }, step: { text: `Added ${added.length} voir dire question${added.length === 1 ? "" : "s"}` } };
    }
  });

  AgentTools.register({
    name: "record_juror",
    description: "Records what happened with one seat in Jury selection: name, notes, answers (question id → answer), and a strike (us, them, cause, or empty to undo) with its reason. Returns the warnings, including Batson problems.",
    parameters: {
      type: "object",
      properties: {
        seat: { type: "integer" }, name: { type: "string" }, notes: { type: "string" },
        answers: { type: "object", additionalProperties: { type: "string" } },
        strike: { type: "string", enum: ["", "us", "them", "cause"] }, reason: { type: "string" }
      },
      required: ["seat"]
    },
    edits: true,
    guide: "record_juror saves a seat's notes, answers or strike; a strike needs a reason about the case, never a protected trait.",
    run: async (args, ctx) => {
      const claim = ctx.claimEdit();
      if (claim && claim.error) return ctx.fail(claim.error);
      const j = JurySelection.setJuror(caseData, args.seat, args);
      if (!j) return ctx.fail(`There is no seat ${args.seat}.`);
      saveCaseState();
      const warnings = JurySelection.warnings(caseData).map(w => w.text);
      return { result: { seat: j.seat, strike: JurySelection.STRIKES[j.strike], warnings }, step: { text: `Seat ${j.seat}${j.name ? ` (${j.name})` : ""} updated${warnings.length ? `; ${warnings.length} warning${warnings.length === 1 ? "" : "s"}` : ""}` } };
    }
  });
})();
