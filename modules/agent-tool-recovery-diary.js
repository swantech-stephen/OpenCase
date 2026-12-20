// Agent tools for the recovery diary (#1161), the same as the Recovery diary window: read it in numbers and add a day.
(function () {
  AgentTools.register({
    name: "recovery_diary",
    description: "The recovery diary (pain and injury diary): each day's pain from 0 to 10, sleep, what the person couldn't do or needed help with, missed work or school and care, with the diary in numbers (days written, average and worst pain, first week against last week, missed days, gaps). It records what the person reported; it says nothing about what a claim is worth.",
    parameters: { type: "object", properties: {
      from: { type: "string", description: "YYYY-MM-DD; only days on or after this" },
      to: { type: "string", description: "YYYY-MM-DD; only days on or before this" }
    } },
    edits: false,
    guide: "recovery_diary reads the pain and recovery diary (pain 0-10, sleep, couldn't do, help, missed work) with its summary.",
    run: async (args) => {
      const rows = RecoveryDiary.list(caseData).filter(e => (!args.from || e.on >= args.from) && (!args.to || e.on <= args.to));
      return { result: { summary: RecoveryDiary.summaryLines(caseData), numbers: RecoveryDiary.summary(caseData),
        entries: rows.slice(-120).map(e => ({ id: e.id, on: e.on, pain: e.pain, sleep: e.sleep, missed: e.missed, couldnt: e.couldnt, help: e.help, care: e.care, note: e.note.slice(0, 600), photos: e.photos.map(u => journalExhibitLabel(u) || "(removed)"), source: e.source })),
        shown: Math.min(rows.length, 120), total: rows.length },
        step: { text: `Read the recovery diary (${rows.length} day${rows.length === 1 ? "" : "s"})` } };
    }
  });

  AgentTools.register({
    name: "add_recovery_diary_day",
    description: "Add a day to the recovery diary from what the person tells you about it: the day, pain 0 to 10, hours of sleep, what they couldn't do, who helped, whether they missed work or school, care (appointments, therapy, medicine) and a note. Use only what they said; leave out what they didn't.",
    parameters: { type: "object", properties: {
      on: { type: "string", description: "YYYY-MM-DD" },
      pain: { type: "integer", minimum: 0, maximum: 10 },
      sleep: { type: "number", description: "Hours of sleep" },
      couldnt: { type: "string", description: "What they couldn't do" },
      help: { type: "string", description: "Who helped, and with what" },
      missed: { type: "boolean", description: "Missed work or school" },
      care: { type: "string" },
      note: { type: "string" }
    }, required: ["on"] },
    edits: true,
    guide: "add_recovery_diary_day writes a day in the recovery diary from what the person says.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const out = addRecoveryEntry(args || {});
      if (out.error) return ctx.fail(out.error);
      return { result: { added: out.entry }, step: { text: `Added ${out.entry.on} to the recovery diary` } };
    }
  });
})();
