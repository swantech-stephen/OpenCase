// Agent tools for subpoenas to people outside the case (issue #319), the same as the Subpoenas window (open-subpoenas.js).
(function () {
  AgentTools.register({
    name: "list_subpoenas",
    description: "Reads the subpoenas to people outside the case: who each is for, what it asks for, when it's due, and where it stands (not served, served, overdue, objected, produced, closed).",
    parameters: { type: "object", properties: {} },
    edits: false,
    guide: "list_subpoenas shows each subpoena to an outside person and where it stands.",
    run: async () => {
      const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      return { result: { ok: true, subpoenas: Subpoenas.list(caseData).map(s => ({ id: s.id, recipient: s.recipient, kind: s.kind, items: s.items, dueOn: s.dueOn, status: Subpoenas.status(caseData, s, today).text, produced: (s.produced || []).map(u => journalExhibitLabel(u)) })) } };
    }
  });

  AgentTools.register({
    name: "add_subpoena",
    description: "Adds a subpoena for records or testimony from someone outside the case (a bank, phone company, employer, witness), like New subpoena in the Subpoenas window. " +
      "It is a draft the user puts on their court's form; it is not issued or served. Give id to change an existing one.",
    parameters: { type: "object", properties: {
      id: { type: "string" },
      recipient: { type: "string" }, address: { type: "string" },
      kind: { type: "string", enum: Object.keys(Subpoenas.KINDS) },
      items: { type: "array", items: { type: "string" }, description: "Each category of documents to produce" },
      dueOn: { type: "string", description: "YYYY-MM-DD" }, place: { type: "string" } }, required: ["recipient"] },
    edits: true,
    guide: "add_subpoena drafts a subpoena to an outside person for the user to review; it doesn't issue or serve it.",
    run: async (args, ctx) => {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const { id, ...fields } = args;
      const out = saveSubpoena(fields, id || null);
      if (out.error) return ctx.fail(out.error);
      const s = out.subpoena;
      return { result: { ok: true, id: s.id }, step: { text: `Subpoena ${s.id} to ${s.recipient}` } };
    }
  });
})();
