// Agent tool for the kind of matter (#1071): the same setMatterType the Kind of matter chooser calls.
(function () {
  AgentTools.register({
    name: "set_matter_type",
    description: "Sets what kind of matter this is: a lawsuit (court case), or business, farm or personal records. A records matter hides the court tools (discovery, motions, trial); nothing is deleted. Use it when the user says this isn't a lawsuit, or that a records matter is going to court.",
    parameters: { type: "object", properties: {
      type: { type: "string", enum: ["lawsuit", "business", "farm", "personal"], description: "The kind of matter" } }, required: ["type"] },
    edits: true,
    guide: "set_matter_type switches the matter between a lawsuit and business, farm or personal records (records matters hide the court tools).",
    run: async (args, ctx) => {
      const id = args && args.type;
      if (!MatterType.find(id)) return ctx.fail(`Unknown matter type "${id}". Use lawsuit, business, farm or personal.`);
      if (MatterType.of(caseData) === id) return { result: { ok: true, unchanged: true, type: id }, step: { text: `Already a ${MatterType.find(id).short.toLowerCase()} matter` } };
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      setMatterType(id);
      return { result: { ok: true, type: id }, step: { text: `Set the matter to ${MatterType.find(id).label.toLowerCase()}` } };
    }
  });
})();
