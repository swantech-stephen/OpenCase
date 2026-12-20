// Agent tool: case_kind (#790). Lists the kinds of case SuperSuit has a dedicated tool for, guesses which fits,
// or sets the case's kind, the same choice as Guided start's "What is your case about?".
AgentTools.register({
  name: "case_kind",
  description: "What kind of case is this (eviction, debt collection, security deposit, unpaid wages, job discrimination, credit report, insurance claim, protection order, small claims, collecting a judgment, bankruptcy)? List the kinds and the tool for each, guess the kind from the case, or set it.",
  parameters: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["list", "guess", "set"], description: "list: every kind and its tool. guess: what the case looks like. set: store the kind." },
      kind: { type: "string", description: "For set: the kind's id (from list), or empty to clear it." }
    },
    required: ["action"]
  },
  edits: true,
  guide: "case_kind: find the dedicated tool for this kind of case (eviction, debt, deposit, wages, discrimination, credit, insurance…) and name it to the user.",
  run: async (args, ctx) => {
    const action = args.action || "list";
    const c = ctx.caseData;
    if (action === "set") {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      let changed;
      try { changed = CaseKinds.set(c, args.kind || ""); } catch (e) { return ctx.fail(e.message); }
      if (changed && typeof saveCaseState === "function") saveCaseState();
      const k = CaseKinds.current(c);
      return { result: { kind: k ? k.id : "", tool: k ? k.tool : "", changed }, step: k ? `Set the kind of case: ${k.label}` : "Cleared the kind of case" };
    }
    const current = CaseKinds.current(c);
    const guess = CaseKinds.suggest(c);
    if (action === "guess") return { result: { current: current ? current.id : "", guess }, step: guess ? `Guessed the kind of case: ${guess.id}` : "No guess for the kind of case" };
    return { result: { current: current ? current.id : "", kinds: CaseKinds.list().map(k => ({ id: k.id, label: k.label, tool: k.tool })) }, step: "Listed the kinds of case" };
  }
});
