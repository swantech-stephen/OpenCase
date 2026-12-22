// Agent tool for To check (#1215): lists what readers filled in that nobody has checked. Read-only: only a person
// looking at the page can mark a field right or fix it (To check in the menu).
(function () {
  if (!window.AgentTools) return;
  AgentTools.register({
    name: "to_check",
    description: "List what the readers filled in (pay stubs, repair estimates, the lease, tax forms, notices, loan statements, utility bills) that nobody has checked against the page yet, deadlines first, then amounts. Only the person can mark one right or fix it, in To check.",
    parameters: { type: "object", properties: { limit: { type: "number", description: "How many to list (default 30)" } } },
    edits: false,
    guide: "to_check lists fields a reader filled in that no person has checked yet (deadlines first); you can't mark them checked: point the person to To check in the menu.",
    run: async args => {
      const xs = ToCheck.pending(caseData), n = Math.max(1, Math.min(200, Number(args.limit) || 30));
      return { result: { ...ToCheck.counts(caseData), items: xs.slice(0, n).map(x => ({ area: x.area, record: x.recordId, field: x.label, value: x.shown, readBy: x.readBy, otherReading: x.alt != null ? x.altShown : undefined, feeds: x.weight === 2 ? "deadline" : x.weight === 1 ? "amount" : undefined })),
        note: "Only the person can check these: To check in the menu shows each next to its page with Right and Fix it." },
        step: { text: `${xs.length} field${xs.length === 1 ? "" : "s"} to check` } };
    }
  });
})();
