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

  // The same as the window's Draft a declaration button (#1167)
  AgentTools.register({
    name: "recovery_declaration",
    description: "Turn the recovery diary (pain diary) into a draft sworn declaration or statement in the person's words, made only from the diary: pain ratings, sleep, missed work, what they couldn't do, help and care, each paragraph citing the diary days. Goes to Drafts for them to read and sign.",
    parameters: { type: "object", properties: {
      from: { type: "string", description: "YYYY-MM-DD; first diary day to use" },
      to: { type: "string", description: "YYYY-MM-DD; last diary day to use" },
      name: { type: "string", description: "The person's full name, if they gave it" },
      parts: { type: "array", items: { type: "string", enum: ["pain", "sleep", "couldnt", "help", "missed", "care"] }, description: "Leave out for all" }
    } },
    edits: true,
    guide: "recovery_declaration drafts a declaration from the recovery diary, citing diary days.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const out = recoveryDeclaration(args || {});
      if (out.error) return ctx.fail(out.error);
      return { result: { draft: out.draft.title, from: out.from, to: out.to, paragraphs: out.paragraphs.map(p => p.text), next: "Read it in Drafts and change anything that isn't right before signing." },
        step: { text: `Drafted ${out.draft.title}` } };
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
