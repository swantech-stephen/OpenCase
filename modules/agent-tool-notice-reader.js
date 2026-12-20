// Agent tool for notices and decision letters (#1211), the same as Notices and decision letters in the menu
(function () {
  AgentTools.register({
    name: "notices",
    description: "Read a notice or decision letter (benefits denial, unemployment, IRS or state tax notice, VA decision, FEMA letter, code violation, HOA letter, school discipline): who sent it, its date, what was decided, any amount, the deadline to appeal or answer (printed, or within N days of the notice's date) and how to answer; keep it with its deadline on the calendar, and say which area it belongs in. Also lists the notices kept.",
    parameters: { type: "object", properties: {
      read: { type: "string", description: "Exhibit id of the notice to read" },
      keep: { type: "boolean", description: "With read: keep it and put its deadline on the calendar (otherwise it's only shown for review)" },
      done: { type: "string", description: "Notice id (N1…) to mark answered" } } },
    edits: true,
    guide: "notices reads any notice or decision letter for its deadline and the area it belongs in; keep: true puts the deadline on the calendar.",
    run: async (args, ctx) => {
      const N = NoticeReader, steps = [];
      let read = null;
      if (args.read) {
        const ex = (CaseDocs.exhibits(caseData) || []).find(x => x.id === args.read);
        if (!ex) return ctx.fail(`No exhibit ${args.read}.`);
        const r = await readNoticeLetter(ex, { outside: ctx.inPool });
        if (r.error) return ctx.fail(r.error);
        read = { fields: Object.fromEntries(Object.entries(r.reading.fields).map(([k, v]) => [N.LABELS[k] || k, N.show(k, v)])), quotes: r.reading.quotes, deadline: r.deadline, areas: r.areas.map(a => a.area) };
        steps.push(`Read the notice ${ex.id}`);
        if (args.keep) {
          const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
          const k = keepNoticeLetter();
          if (k.error) return ctx.fail(k.error);
          steps.push(k.notice.due ? `Kept it; ${k.notice.due} is on the calendar` : "Kept it");
        }
      }
      if (args.done) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        const r = N.setDone(caseData, args.done, true); if (r.error) return ctx.fail(r.error);
        saveCaseState(); steps.push(`Marked ${args.done} answered`);
      }
      return { result: { read, note: read && !args.keep ? "Shown for review in Notices and decision letters. Call again with keep: true to put the deadline on the calendar." : undefined, notices: N.summary(caseData) }, step: { text: steps.join("; ") || "Listed the notices" } };
    }
  });
})();
