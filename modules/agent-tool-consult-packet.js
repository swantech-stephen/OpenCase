// Agent tool: draft_consult_packet (issue #349), the same as Case → Lawyer consult packet. Questions the agent adds
// are marked as suggestions for the person to edit, reorder or remove.
AgentTools.register({
  name: "draft_consult_packet",
  description: "The lawyer consult packet: questions for a one-hour consultation, the key exhibits and the person's goal, printed with the case, claims, deadlines, discovery problems and chronology. Without arguments it reads the packet. questions are added as suggestions; exhibits replaces the key exhibit list. Questions only: never opinions about the case.",
  parameters: {
    type: "object",
    properties: {
      questions: { type: "array", items: { type: "string" }, description: "Questions to suggest, each one sentence" },
      exhibits: { type: "array", items: { type: "string" }, description: "Exhibit labels to bring, e.g. 'Exhibit 3'" },
      goal: { type: "string", description: "Only if the person said what they want from the consultation" }
    }
  },
  edits: true,
  subagents: true,
  guide: "draft_consult_packet reads or adds suggested questions and key exhibits to the lawyer consult packet.",
  run: async (args, ctx) => {
    const qs = (args.questions || []).map(q => String(q || "").trim()).filter(Boolean);
    const exs = Array.isArray(args.exhibits) ? args.exhibits : null;
    if (qs.length || exs || args.goal) {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const c = ConsultPacket.data(caseData);
      qs.forEach(q => ConsultPacket.addQuestion(caseData, q, { drafted: true }));
      if (exs) c.exhibits = exs.map(x => CaseDocs.exhibits(caseData).find(e => e.id.toLowerCase() === String(x).toLowerCase().trim())?.id).filter(Boolean);
      if (args.goal) c.goal = String(args.goal);
      saveCaseState();
    }
    const p = ConsultPacket.build(caseData);
    return {
      result: { questions: p.questions, exhibits: p.exhibits.map(x => ({ label: x.label, pages: x.pages })), deadlines: p.deadlines.length, discoveryProblems: p.discovery.length, chronology: p.timeline.length },
      step: qs.length || exs ? `Added ${qs.length} suggested question${qs.length === 1 ? "" : "s"} to the consult packet` : "Read the consult packet"
    };
  }
});
