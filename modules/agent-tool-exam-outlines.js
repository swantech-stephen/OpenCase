// Agent tools for examination outlines (#542), the same as the Examination outlines window
(function () {
  AgentTools.register({
    name: "examination_outline",
    description: "Direct or cross examination outline for a witness or party: the questions, built from the chronology, exhibit pages and discovery answers that mention them, impeachment from contradictions, which questions were asked, and which case-board elements the witness helps prove. With no witness, lists the witnesses. Read only.",
    parameters: { type: "object", properties: {
      witness: { type: "string", description: "The person's id or name from People" },
      kind: { type: "string", enum: ["direct", "cross"], description: "Leave out to use the witness's saved or default kind" } } },
    edits: false,
    guide: "examination_outline builds the direct or cross outline for one witness from the record.",
    run: async (args) => {
      if (!args.witness) return { result: { witnesses: ExamOutlines.witnesses(caseData), check: ExamOutlines.CHECK } };
      const o = ExamOutlines.build(caseData, args.witness, { kind: args.kind });
      if (o.error) return { result: { error: o.error, witnesses: ExamOutlines.witnesses(caseData) } };
      return { result: { outline: ExamOutlines.text(o), counts: o.counts, kind: o.kind, check: ExamOutlines.CHECK } };
    }
  });
  AgentTools.register({
    name: "edit_examination_outline",
    description: "Change a witness's examination outline: add questions (with the topic and where each comes from), remove a question by its id, mark questions asked, or switch between direct and cross.",
    parameters: { type: "object", properties: {
      witness: { type: "string", description: "The person's id or name from People" },
      kind: { type: "string", enum: ["direct", "cross"] },
      add: { type: "array", items: { type: "object", properties: { topic: { type: "string" }, text: { type: "string" }, source: { type: "string", description: "Exhibit page, chronology entry or discovery answer it comes from" } }, required: ["text"] } },
      remove: { type: "array", items: { type: "string" }, description: "Question ids from examination_outline" },
      asked: { type: "array", items: { type: "string" }, description: "Question ids to mark asked" } },
      required: ["witness"] },
    edits: true,
    guide: "edit_examination_outline adds, removes or checks off questions in a witness's outline.",
    run: async (args, ctx) => {
      const o = ExamOutlines.build(caseData, args.witness);
      if (o.error) return ctx.fail(o.error);
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const id = o.person.id, done = [];
      if (args.kind) { const r = setExamKind(id, args.kind); if (r.error) return ctx.fail(r.error); done.push(`switched to ${args.kind}`); }
      (args.add || []).forEach(a => { const r = addExamQuestion(id, a); if (!r.error && !r.duplicate) done.push(`added “${r.question.text}”`); });
      (args.remove || []).forEach(q => { removeExamQuestion(id, q); done.push(`removed ${q}`); });
      (args.asked || []).forEach(q => { checkExamQuestion(id, q, true); done.push(`asked ${q}`); });
      return { result: { witness: o.person.name, changes: done, outline: ExamOutlines.text(ExamOutlines.build(caseData, id)) },
        step: { text: `Updated the ${o.person.name} outline (${done.length} change${done.length === 1 ? "" : "s"})` } };
    }
  });
})();
