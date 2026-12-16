// Agent tools for deadlines (issue #273): list them with the rule and the count, and record how papers were served.
// They call the same functions as the Deadlines dialog.
AgentTools.register({
  name: "list_deadlines",
  description: "Lists every deadline in the case, soonest first (what is due next, my next deadline): our answer to the complaint, our responses to the other side's discovery and court deadlines, each with the due date, the rule cited, how it was counted and how many days are left.",
  parameters: { type: "object", properties: {} },
  edits: false,
  guide: "list_deadlines: every deadline with its rule and how it was counted; use it before advising on what is due.",
  run: async () => {
    const all = DeadlineRules.list(caseData);
    const result = all.map(d => ({ id: d.id, title: d.title, due: d.due, status: d.done ? "done" : d.when, rule: d.rule, counted: d.steps.join(" "), ...(d.method ? { servedBy: d.method } : {}), ...(d.warning ? { warning: d.warning } : {}) }));
    const open = all.filter(d => !d.done).length;
    return { result: result.length ? result : "No deadlines yet: no served dates are recorded.", step: { text: `Listed ${open} open deadline${open === 1 ? "" : "s"}` } };
  }
});

AgentTools.register({
  name: "set_service",
  description: "Records how and when the other side's papers were served on us, which starts or changes a deadline. For discovery give kind (interrogatories, documentRequests, admissions) and either deadline (an id from list_deadlines) or numbers (their request numbers), with method (hand, electronic, mail, clerk, consented) and/or servedOn (YYYY-MM-DD). For the complaint give kind: complaint with servedOn, and answerFiled when our answer is filed. Only record what a document or the user says.",
  parameters: {
    type: "object",
    properties: {
      kind: { type: "string", enum: ["complaint", "interrogatories", "documentRequests", "admissions"] },
      deadline: { type: "string", description: "A deadline id from list_deadlines" },
      numbers: { type: "array", items: { type: "integer" }, description: "Their request numbers (1-based, counting only their requests)" },
      method: { type: "string", enum: DeadlineRules.METHOD_IDS },
      servedOn: { type: "string", description: "YYYY-MM-DD" },
      answerFiled: { type: "boolean" },
      source: { type: "string", description: "Where this comes from, e.g. the certificate of service, Discovery 2, Pg 5" }
    },
    required: ["kind"]
  },
  edits: true,
  guide: "set_service: record when and how their papers were served (from a certificate of service), which sets the deadline.",
  run: async (args, ctx) => {
    if (args.kind === "complaint") {
      if (!args.servedOn && args.answerFiled === undefined) return ctx.fail("Give servedOn or answerFiled.");
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const changed = setComplaintServed({ servedOn: args.servedOn, answerFiled: args.answerFiled });
      renderAll();
      const d = DeadlineRules.list(caseData).find(x => x.id === "answer");
      return { result: { changed, deadline: d ? DeadlineRules.line(d) : "No answer deadline: we are not the defendant, or no date is recorded." }, step: { text: changed ? "Recorded when the complaint was served" : "Complaint service already recorded" } };
    }
    const kind = args.kind === "admissions" ? "timeline" : args.kind;
    let indexes = [];
    if (args.deadline) {
      const d = DeadlineRules.list(caseData).find(x => x.id === args.deadline);
      if (!d || !d.indexes) return ctx.fail(`No discovery deadline "${args.deadline}". Call list_deadlines for the ids.`);
      indexes = d.indexes;
    } else if (Array.isArray(args.numbers) && args.numbers.length) {
      const theirs = [];
      (caseData[kind] || []).forEach((item, i) => { if (item && PartySide.isTheirs(item, caseData.partyRole)) theirs.push(i); });
      indexes = args.numbers.map(n => theirs[n - 1]).filter(i => i != null);
      if (!indexes.length) return ctx.fail("None of those numbers match their requests.");
    } else return ctx.fail("Give deadline or numbers.");
    if (!args.method && !args.servedOn) return ctx.fail("Give method or servedOn.");
    { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
    const changed = setDeadlineService(kind, indexes, { method: args.method, servedOn: args.servedOn });
    renderAll();
    const after = DeadlineRules.list(caseData).filter(d => d.indexes && d.indexes.some(i => indexes.includes(i)));
    return { result: { changed, deadlines: after.map(DeadlineRules.line) }, step: { text: `Recorded service for ${indexes.length} request${indexes.length === 1 ? "" : "s"}` } };
  }
});
