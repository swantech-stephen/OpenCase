// Agent tool: witness statements (issue #364). Reads a person's interview sheet, records answers the person gives
// in the chat, drafts paragraphs from the answers as given, sets the status and makes the declaration draft: the
// same functions the Statement window's buttons call.
AgentTools.register({
  name: "witness_statement",
  description: "A witness's interview sheet and declaration. Find the person by person (name). action 'read' gives the questions, answers, paragraphs and status; 'answer' records answers the user gives you (answers: [{ question: number, answer: their words }]), and 'ask' adds a question (question); 'paragraphs' makes the declaration paragraphs from the answers as given; 'status' sets status (draft, sent, signed); 'declaration' makes the declaration draft; 'link' makes a one-time phone link the witness opens to answer the questions and sign (days: how long it works, default 14). Never invent or embellish a witness's answers: record only what the user says the witness said.",
  parameters: { type: "object", properties: {
    action: { type: "string", enum: ["read", "answer", "ask", "paragraphs", "status", "declaration", "link"] }, days: { type: "integer" },
    person: { type: "string" }, question: { type: "string" }, status: { type: "string", enum: ["draft", "sent", "signed"] },
    answers: { type: "array", items: { type: "object", properties: { question: { type: "integer" }, answer: { type: "string" } }, required: ["question", "answer"] } }
  }, required: ["action", "person"] },
  edits: true,
  subagents: true,
  guide: "To take down what a witness says and turn it into a declaration they can sign, witness_statement ('read', then 'answer' with their words, 'paragraphs', 'declaration').",
  run: async (args, ctx) => {
    const want = String(args.person || "").trim().toLowerCase();
    const person = People.kept(ctx.caseData).find(p => p.name.toLowerCase() === want) || People.kept(ctx.caseData).find(p => want && p.name.toLowerCase().includes(want));
    if (!person) return ctx.fail(`No one called "${args.person}" in People. Add them first.`);
    const read = () => WitnessStatements.forPerson(ctx.caseData, person.id);
    if (args.action === "read") {
      const s = read();
      return { result: { person: person.name, status: s.status, sent: s.sentAt || undefined, signed: s.signedAt || undefined,
        questions: s.questions.map((q, i) => ({ n: i + 1, question: q.q, answer: q.a || "" })),
        paragraphs: s.paragraphs.map((p, i) => ({ n: i + 2, text: p.text })) }, step: `Read ${person.name}'s statement` };
    }
    { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
    if (args.action === "link") {
      const out = await makeWitnessLink(person.id, { days: args.days });
      if (out.error) return ctx.fail(out.error);
      return { result: { link: out.link, note: `Give ${person.name} this link to answer and sign on their phone. What they send comes to the phone apps inbox for the user to accept.` }, step: `Made a witness link for ${person.name}` };
    }
    const s = read();
    if (args.action === "answer") {
      const done = [];
      for (const a of args.answers || []) {
        const q = s.questions[Number(a.question) - 1];
        if (q && String(a.answer || "").trim()) { q.a = String(a.answer).trim(); done.push(a.question); }
      }
      saveCaseState();
      if (typeof renderWitnessStatement === "function") renderWitnessStatement();
      return done.length ? { result: `Recorded answers to question${done.length === 1 ? "" : "s"} ${done.join(", ")}.`, step: `Recorded ${person.name}'s answers` } : ctx.fail("No matching questions to answer.");
    }
    if (args.action === "ask") {
      const q = WitnessStatements.addQuestion(s, args.question);
      if (!q) return ctx.fail("Give the question to add.");
      saveCaseState();
      return { result: `Added question ${s.questions.length}.`, step: `Added a question for ${person.name}` };
    }
    if (args.action === "paragraphs") {
      const p = statementUseAnswers(person.id);
      return p && p.length ? { result: `${p.length} paragraphs made from the answers.`, step: `Drafted ${person.name}'s paragraphs` } : ctx.fail("There are no answers yet.");
    }
    if (args.action === "status") return statementSetStatus(person.id, args.status) ? { result: `Marked ${args.status}.`, step: `Marked ${person.name}'s statement ${args.status}` } : ctx.fail("Status must be draft, sent or signed.");
    if (args.action === "declaration") {
      const t = makeDeclaration(person.id);
      return t ? { result: `Made the draft "${t}" in Drafts. The witness must read and agree with every paragraph before signing.`, step: `Made ${person.name}'s declaration` } : ctx.fail("There are no answers yet.");
    }
    return ctx.fail("Unknown action.");
  }
});
