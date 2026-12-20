// Agent tool: court_access (issue #492). The same requests the Interpreter and access dialog keeps.
AgentTools.register({
  name: "court_access",
  description: "Interpreter or accessibility (ADA accommodation) requests to the court: list them, add one for the person or a witness (spoken-language interpreter, sign language, hearing assistance, mobility, remote appearance), or draft the request letter.",
  parameters: {
    type: "object",
    properties: {
      add: { type: "object", description: "A request to add", properties: {
        who: { type: "string", description: "Who needs it (a name; leave empty for the person using SuperSuit)" },
        kind: { type: "string", enum: CourtAccess.KINDS.map(k => k.id) },
        detail: { type: "string", description: "The language and dialect for an interpreter, or what is needed" },
        date: { type: "string", description: "The hearing date it is for, YYYY-MM-DD (optional)" }
      } },
      draft: { type: "string", description: "A request id to draft the letter for" }
    }
  },
  edits: true,
  subagents: true,
  guide: "court_access lists, adds (add: {kind, detail, who, date}) and drafts (draft: id) interpreter and accessibility requests to the court.",
  run: async (args = {}, ctx) => {
    if (args.add || args.draft) {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
    }
    if (args.add) {
      const who = String(args.add.who || "").trim() || getDocumentContext().activeParty || "Me";
      const person = People.list(caseData).find(p => p.name === who);
      const res = CourtAccess.add(caseData, { ...args.add, who, personId: person ? person.id : "" });
      if (res.error) return ctx.fail(res.error);
      saveCaseState();
      return { result: { added: res.request }, step: `Added a ${CourtAccess.kindOf(res.request.kind).label.toLowerCase()} request for ${res.request.who}` };
    }
    if (args.draft) {
      const d = draftCourtAccessRequest(args.draft);
      if (!d) return ctx.fail("No request with that id.");
      saveCaseState();
      return { result: { drafted: d.title }, step: `Drafted ${d.title}` };
    }
    return { result: { requests: CourtAccess.list(caseData), kinds: CourtAccess.KINDS.map(k => ({ id: k.id, label: k.label })) }, step: "Read the interpreter and accessibility requests" };
  }
});
