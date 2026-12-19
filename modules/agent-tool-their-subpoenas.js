// Agent tool for "Their subpoenas" (#656): the same list, flags, deadline and drafts as the window.
(function () {
  AgentTools.register({
    name: "review_their_subpoena",
    rules: ["US", "GA"],
    description: "When the other side subpoenaed our bank, employer, doctor or phone company: records the subpoena, flags requests that reach beyond " +
      "the case, privileged or medical records and too little time, gives the deadline to object, and drafts an objection letter or a motion to quash or modify.",
    parameters: {
      type: "object",
      properties: {
        subpoena: { type: "string", description: "Id (TS1) to work on. Omit with recipient to add one; omit both to list." },
        recipient: { type: "string" },
        items: { type: "array", items: { type: "string" }, description: "What it asks for, one per item" },
        noticedOn: { type: "string", description: "YYYY-MM-DD notice reached us" },
        complyOn: { type: "string", description: "YYYY-MM-DD compliance date on the subpoena" },
        drop: { type: "array", items: { type: "string" }, description: "Flag keys that don't apply" },
        draft: { type: "string", enum: ["objection", "motion", "modify"] }
      }
    },
    edits: true,
    subagents: true,
    guide: "For a subpoena the other side served on someone else for our records (to object or quash), use review_their_subpoena.",
    run: async (args, ctx) => {
      const law = lawGaUs();
      const view = s => ({ id: s.id, recipient: s.recipient, items: s.items, noticedOn: s.noticedOn, complyOn: s.complyOn, ...TheirSubpoenas.objectBy(s, law),
        flags: TheirSubpoenas.flags(caseData, s).map(f => ({ ...f, kept: (s.decisions || {})[f.key] !== false })), produced: (s.produced || []).length, missing: TheirSubpoenas.missing(caseData, s) });
      if (!args.subpoena && !args.recipient) return { result: { subpoenas: TheirSubpoenas.list(caseData).map(view) }, step: { text: "Listed their subpoenas" } };
      const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
      let s;
      if (!args.subpoena) {
        const out = TheirSubpoenas.add(caseData, { recipient: args.recipient, items: args.items || [], noticedOn: args.noticedOn, complyOn: args.complyOn });
        if (out.error) return ctx.fail(out.error);
        s = out.subpoena;
      } else {
        s = TheirSubpoenas.find(caseData, args.subpoena);
        if (!s) return ctx.fail(`No subpoena ${args.subpoena}.`);
        const f = {};
        ["recipient", "items", "noticedOn", "complyOn"].forEach(k => { if (args[k] != null) f[k] = args[k]; });
        if ((args.drop || []).length) f.decisions = Object.fromEntries(args.drop.map(k => [k, false]));
        TheirSubpoenas.edit(caseData, s.id, f);
      }
      saveCaseState();
      const drafted = args.draft ? draftTheirSubpoena(s.id, args.draft) : null;
      return { result: { ...view(s), drafted, note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted ${drafted.titles.join(", ")}` : `${s.id}: ${s.recipient}` } };
    }
  });
})();
