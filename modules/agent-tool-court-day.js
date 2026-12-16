// Agent tools for the court day checklist (issue #557), the same as the Court day checklist window (open-court-day.js).
(function () {
  AgentTools.register({
    name: "court_day_checklist",
    description: "Reads the checklist for a hearing or trial day: where and when to arrive, the exhibits with how many copies (judge, each other side, the witness, you) and originals, the papers to bring, and which items are already ticked. Can also draft it to print.",
    parameters: { type: "object", properties: {
      hearing: { type: "string", description: "Part of the hearing's title or its date (YYYY-MM-DD); the next one when empty" },
      draft: { type: "boolean", description: "Also draft the printable checklist" } } },
    edits: false,
    guide: "court_day_checklist lists what to bring and when to arrive for a hearing or trial, with copy counts per exhibit.",
    run: async (args) => {
      const h = courtDayHearing(args.hearing);
      if (!h) return { result: { ok: false, error: "No hearings or trial dates on the court calendar from today on." } };
      const list = args.draft ? draftCourtDayChecklist(h) : CourtDay.build(caseData, h);
      return { result: { ok: true, hearing: h, arriveBy: list.arriveBy, copies: list.copies, ready: `${list.checked} of ${list.total}`,
        sections: list.sections.map(s => ({ title: s.title, items: s.items.map(i => ({ text: i.text, detail: i.detail, done: i.done })) })), drafted: !!args.draft },
        step: args.draft ? { text: `Court day checklist for ${h.title}` } : undefined };
    }
  });
})();
