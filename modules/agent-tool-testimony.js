// Agent tools for My statements and Case memory (issue #451): read what the person already told SuperSuit, and
// propose a note to remember. A proposed note waits in the chat with Keep and Dismiss, the same as a note the
// person adds on the My statements panel (open-testimony.js); nothing is kept on its own.
(function () {
  const clip = (t, n) => { const s = String(t || ""); return s.length > n ? `${s.slice(0, n)}…` : s; };
  const day = at => (at ? new Date(at).toISOString().slice(0, 10) : "");

  AgentTools.register({
    name: "read_my_statements",
    description: "Reads what the user has already told you about what happened, in their own words: their chat messages about the case, their case interview answers (with the question each answered), their Tell your story text and what they typed on My statements, plus the Case memory notes they kept. Give query to get the ones about something (a person, a date, an event); without it, the newest first. Read this before asking the user something they may have already said.",
    parameters: { type: "object", properties: {
      query: { type: "string", description: "Words to look for, such as a name, place or event" },
      max: { type: "integer", description: "How many statements, up to 40 (default 15)" } } },
    edits: false,
    guide: "read_my_statements reads what the user already told you (chat, interview, story) and their Case memory; check it before asking them again.",
    run: async args => {
      const max = Math.max(1, Math.min(40, Number(args && args.max) || 15));
      const r = Testimony.search(caseData, (args && args.query) || "", { max });
      const total = Testimony.counts(caseData);
      return { result: { ok: true, total: total.statements,
        statements: r.statements.map(s => ({ date: day(s.at), source: Testimony.SOURCES[s.source] || s.source, ...(s.question ? { question: clip(s.question, 300) } : {}), text: clip(s.text, 3000) })),
        memory: r.notes.map(n => n.text) },
        step: { text: `Read ${r.statements.length} of ${total.statements} statement${total.statements === 1 ? "" : "s"}${args && args.query ? ` about "${clip(args.query, 40)}"` : ""}` } };
    }
  });

  AgentTools.register({
    name: "remember",
    description: "Proposes a short note for Case memory so neither of you has to repeat it, such as \"The property manager is the landlord's brother\" or \"Exhibit 10's texts are from the second phone\". The user keeps or dismisses it; kept notes are in every later request. Only note what the user said or what the case shows, with where it came from.",
    parameters: { type: "object", properties: {
      note: { type: "string", description: "One fact, under 400 characters" },
      source: { type: "string", description: "Where it came from, such as \"your message today\" or \"Exhibit 4, Pg 2\"" } }, required: ["note"] },
    edits: false,
    subagents: false,
    guide: "remember proposes a one-line Case memory note (the user keeps or dismisses it); use it for facts they'd otherwise have to repeat.",
    run: async (args, ctx) => {
      const out = Testimony.addNote(caseData, args && args.note, { by: "agent", source: (args && args.source) || "" });
      if (out.error) return ctx.fail(out.error);
      if (out.duplicate) return { result: { ok: true, already: out.note.status, note: out.note.text }, step: { text: `Already in Case memory: ${clip(out.note.text, 80)}` } };
      if (!Array.isArray(caseData.chatMessages)) caseData.chatMessages = [];
      caseData.chatMessages.push({ role: "assistant", kind: "memory-offer", noteId: out.note.id, timestamp: new Date().toISOString() });
      saveCaseState();
      if (typeof renderCaseChat === "function") renderCaseChat();
      return { result: { ok: true, proposed: out.note.text, waitingFor: "the user to press Keep or Dismiss" } };
    }
  });
})();
