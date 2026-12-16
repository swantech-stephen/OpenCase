// Agent tool: limitations_check. What Claims → Time limits to file shows (open-limitations.js, limitations.js):
// each count's kind of claim, the date it arose, the period listed with its statute, the last day to file and the
// things that can move it. With set, records a count's kind of claim, date or typed period, as the dialog does.
AgentTools.register({
  name: "limitations_check",
  description: "Time limits to file each claim (statute of limitations): for each count, the kind of claim, the date it arose, the period listed for " +
    "that kind of claim in the case's jurisdiction with the statute cited, the last day to file, days left, and things that can move the date " +
    "(discovery of the harm, a minor, tolling) for the user to look into. With set, records a count's kind of claim, date it arose or period.",
  parameters: {
    type: "object",
    properties: {
      set: {
        type: "array",
        description: "Changes to make: one entry per count. Only when the user told you the date or kind of claim.",
        items: {
          type: "object",
          properties: {
            count: { type: "integer", description: "The count's number (1 for Count I)" },
            type: { type: "string", enum: Limitations.TYPES.map(t => t.id) },
            arose: { type: "string", description: "YYYY-MM-DD, the date the claim arose" },
            years: { type: "number", description: "A period the user gave, in years, instead of the one listed" }
          },
          required: ["count"]
        }
      }
    }
  },
  edits: true,
  guide: "limitations_check lists each claim's time limit to file; present the periods as information ('the period listed for this kind of claim is…', with the statute) and ask the user to check the statute and the things that can move the date. Never say a claim is or isn't time-barred.",
  run: async (args, ctx) => {
    const set = Array.isArray(args.set) ? args.set : [];
    const changed = [];
    if (set.length) {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      for (const s of set) {
        const i = Number(s.count) - 1;
        if (!(caseData.counts || [])[i]) return ctx.fail(`There is no Count ${s.count}.`);
        const patch = {};
        if (s.type) patch.type = s.type;
        if (s.arose) { if (!/^\d{4}-\d{2}-\d{2}$/.test(s.arose)) return ctx.fail("arose must be YYYY-MM-DD."); patch.arose = s.arose; }
        if (s.years) patch.years = s.years;
        if (setCountLimitation(i, patch)) changed.push(s.count);
      }
      if (typeof refreshCounts === "function") refreshCounts();
    }
    const rows = Limitations.all(caseData).map(r => ({
      count: r.index + 1, title: r.count.title || "", kind: r.typeLabel || null, kindGuessed: r.guessed || undefined,
      arose: r.arose || null, periodYears: r.years || null, statute: r.cite || null, fromMemory: r.years && !r.checked ? true : undefined,
      lastDay: r.lastDay || null, daysLeft: r.daysLeft, filed: r.filed || undefined, stillNeeded: r.missing.length ? r.missing : undefined
    }));
    return {
      result: {
        counts: rows.length ? rows : "No counts yet.",
        toLookInto: Limitations.FLAGS.any,
        note: "Periods here were entered from memory and must be checked against the statute cited. This is information, not a decision about whether a claim is timely."
      },
      step: changed.length ? `Recorded the time limit details for Count${changed.length === 1 ? "" : "s"} ${changed.join(", ")}` : "Read the time limits to file"
    };
  }
});
