// Agent tool: case interview. Lets the chat run the same interview as Case → Case interview: read where it is,
// pass on the person's own answer and get the next question, and add or dismiss what the answers suggested.
// The same functions the interview window's buttons call.
AgentTools.register({
  name: "case_interview",
  description: "The case interview: the AI interviewer asks the person follow-up questions one at a time and suggests facts, people, evidence to collect and money lost from their answers. Before each question the interviewer reads what it needs from the case (chronology, discovery and responses, documents), so it asks about what's missing or doesn't line up. action 'open' opens the interview window for the person; 'start' begins from what's already in the case (optionally with focus: gaps, their-discovery, their-answer, evidence or damages) and returns the first question; 'read' gives the current question, the recent conversation, the suggestions waiting (with ids), what's still unclear and the To collect list; 'answer' passes the person's own answer (answer: their exact words, never yours) and returns the next question to put to them; 'add' adds suggestions to the case (ids, or kind: fact, person, evidence, damage or all); 'dismiss' drops suggestions (ids). Ask the person the interviewer's question word for word and wait for their reply before calling 'answer'.",
  parameters: { type: "object", properties: {
    action: { type: "string", enum: ["open", "start", "read", "answer", "add", "dismiss"] },
    focus: { type: "string", enum: CaseInterview.FOCUSES.map(f => f.id).filter(Boolean), description: "For 'start': what to go over first" },
    answer: { type: "string", description: "The person's answer, in their exact words" },
    ids: { type: "array", items: { type: "string" } },
    kind: { type: "string", enum: ["fact", "person", "evidence", "damage", "all"] }
  }, required: ["action"] },
  edits: true,
  subagents: false,
  guide: "To interview the person about what happened and build the case from their answers, case_interview ('read' for the question, put it to them, 'answer' with their exact words, 'add' the suggestions they agree to). Facts only, no legal advice.",
  run: async (args, ctx) => {
    const cd = ctx.caseData;
    const s = CaseInterview.state(cd);
    const brief = x => ({ id: x.id, kind: x.kind, ...(x.kind === "fact" ? { date: x.date, fact: x.event, theirWords: x.quote, source: x.source }
      : x.kind === "person" ? { name: x.name, role: x.role, how: x.how } : x.kind === "evidence" ? { what: x.what, whoHas: x.whoHas, shows: x.forFact }
      : { amount: x.amount, description: x.description, date: x.date }) });
    if (args.action === "open") {
      openCaseInterview();
      return { result: "Opened the case interview for the person.", step: "Opened the case interview" };
    }
    if (args.action === "read") {
      const q = CaseInterview.lastQuestion(s);
      return { result: { question: q ? q.text : "", topic: q ? q.topic : "", finished: s.finished,
        recent: s.turns.slice(-12).map(t => `${t.role === "q" ? "Q" : "A"}: ${t.text}`),
        waiting: CaseInterview.pending(cd).map(brief), unclear: s.unclear,
        toCollect: s.toCollect.map(c => ({ what: c.what, whoHas: c.whoHas, done: c.done })) }, step: "Read the case interview" };
    }
    if (args.action === "answer" || args.action === "start") {
      if (args.action === "start" && s.turns.length > 1) return ctx.fail("The interview has already started. Use 'read' for the current question, or ask the person to press Start over.");
      if (args.focus) CaseInterview.setFocus(cd, args.focus);
      const r = await interviewSend(args.action === "start" ? CaseInterview.START_FROM_CASE : args.answer, { outside: ctx.inPool });
      if (r.error) return ctx.fail(r.error);
      return { result: { nextQuestion: r.question, toPinDown: r.why, basedOn: r.basedOn || "", finished: r.finished, suggested: r.added.map(brief) },
        step: `Interview: ${r.added.length} suggestion${r.added.length === 1 ? "" : "s"} from the answer` };
    }
    { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
    if (args.action === "add") {
      if (args.kind) {
        const n = interviewAcceptAll(args.kind === "all" ? undefined : args.kind);
        return n ? { result: `Added ${n} to the case.`, step: `Added ${n} interview suggestion${n === 1 ? "" : "s"}` } : ctx.fail("Nothing of that kind is waiting.");
      }
      const done = (args.ids || []).filter(id => !interviewAccept(id, { quiet: true }).error);
      renderAll();
      if (typeof renderCaseInterview === "function") renderCaseInterview();
      return done.length ? { result: `Added ${done.length} to the case.`, step: `Added ${done.length} interview suggestion${done.length === 1 ? "" : "s"}` } : ctx.fail("None of those ids are waiting.");
    }
    if (args.action === "dismiss") {
      const done = (args.ids || []).filter(id => interviewDismiss(id));
      return done.length ? { result: `Dismissed ${done.length}.`, step: "Dismissed interview suggestions" } : ctx.fail("None of those ids are waiting.");
    }
    return ctx.fail("Unknown action.");
  }
});
