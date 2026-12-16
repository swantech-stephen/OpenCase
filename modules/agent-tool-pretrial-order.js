// Agent tools for the pretrial order (#477): what's ready and missing, and the draft, like the Pretrial order window.
(function () {
  AgentTools.register({
    name: "pretrial_order",
    description: "Checks the pretrial order (pretrial statement) the court wants before trial: which parts the case already fills (claims, defenses, stipulated facts, contested issues, witnesses, exhibits, trial length), what's missing and the due date. With draft: true, saves the draft to Drafts with the missing parts marked.",
    parameters: { type: "object", properties: { draft: { type: "boolean", description: "Save the pretrial order draft" } } },
    edits: true,
    guide: "pretrial_order lists what the pretrial order still needs; draft it only when asked, and tell the person which parts are marked to finish.",
    run: async (args, ctx) => {
      const r = PretrialOrder.readiness(caseData);
      if (!args.draft) return { result: { ok: true, ...r } };
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const d = draftPretrialOrder();
      return { result: { ok: true, draft: d.title, ...r }, step: { text: `Drafted the pretrial order (${r.missing.length} part${r.missing.length === 1 ? "" : "s"} to finish)` } };
    }
  });
})();
