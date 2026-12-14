// Agent tools for live trial mode (issue #280): the same notes, objections and exhibit log the Live trial screen
// (open-live-trial.js) keeps. trial_day_report reads a day; log_trial_event writes a note, an objection with its ruling,
// or an exhibit offered / admitted / excluded, as a person would by tapping the screen.
(function () {
  const personOf = name => {
    const want = String(name || "").trim().toLowerCase();
    if (!want) return null;
    const list = People.list(caseData);
    return list.find(p => p.id === name) || list.find(p => p.name.toLowerCase() === want) || list.find(p => p.name.toLowerCase().includes(want)) || null;
  };
  const exhibitOf = ref => {
    const want = String(ref || "").trim().toLowerCase();
    return LiveTrial.exhibits(caseData).find(x => x.label.toLowerCase() === want || String(x.ex.id).toLowerCase() === want) || null;
  };

  AgentTools.register({
    name: "trial_day_report",
    description: "The live trial log for one day: exhibits offered, admitted or excluded, objections with their rulings, and the notes taken on each witness's testimony. " +
      "Also lists the trial days on record and which trial exhibits are in evidence.",
    parameters: { type: "object", properties: { day: { type: "string", description: "YYYY-MM-DD; defaults to the latest day on record." } } },
    edits: false,
    guide: "For what happened at trial (testimony notes, objections, exhibits admitted), call trial_day_report.",
    run: async (args) => {
      const days = LiveTrial.days(caseData);
      const day = /^\d{4}-\d{2}-\d{2}$/.test(String(args.day || "")) ? args.day : (days[0] || LiveTrial.dayOf(new Date()));
      const inEvidence = LiveTrial.exhibits(caseData).filter(x => x.status === "admitted").map(x => x.label);
      return { result: { day, days, inEvidence, report: LiveTrial.dayReport(caseData, day) }, step: { text: `Read the trial log for ${day}` } };
    }
  });

  AgentTools.register({
    name: "log_trial_event",
    description: "Record something that happened in court, as on the Live trial screen: a note of what a witness said (kind 'note'), " +
      "an objection and the judge's ruling (kind 'objection'), or a trial exhibit offered, admitted or excluded (kind 'exhibit'). " +
      `Objections: ${LiveTrial.OBJECTIONS.map(o => o.id).join(", ")}.`,
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["note", "objection", "exhibit"] },
        witness: { type: "string", description: "The witness's name as on the People list (notes and objections)." },
        text: { type: "string", description: "The note (kind 'note'), or an optional remark on the objection." },
        objection: { type: "string", description: "Objection id (kind 'objection')." },
        by: { type: "string", enum: ["us", "them"], description: "Whose objection." },
        ruling: { type: "string", enum: ["sustained", "overruled", "pending"] },
        exhibit: { type: "string", description: "Trial exhibit label such as P-3, or its working id (kind 'exhibit')." },
        status: { type: "string", enum: ["offered", "admitted", "excluded", "withdrawn", "objected"] }
      },
      required: ["kind"]
    },
    edits: true,
    guide: "When the user tells you what happened in court (testimony, an objection and ruling, an exhibit admitted), log_trial_event it.",
    run: async (args, ctx) => {
      const person = args.witness ? personOf(args.witness) : null;
      if (args.witness && !person && args.kind !== "exhibit") return ctx.fail(`No one named "${args.witness}" on the People list.`);
      let text;
      if (args.kind === "exhibit") {
        const x = exhibitOf(args.exhibit);
        if (!x) return ctx.fail(`No trial exhibit "${args.exhibit}". Trial exhibits: ${LiveTrial.exhibits(caseData).map(e => e.label).join(", ") || "none yet"}.`);
        if (!Presentation.STATUSES.includes(args.status)) return ctx.fail("Give status: offered, objected, admitted, excluded or withdrawn.");
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        Presentation.record(caseData, x.key, args.status, { label: x.label });
        text = `${x.label} ${args.status}`;
      } else if (args.kind === "objection") {
        if (!LiveTrial.OBJECTIONS.some(o => o.id === args.objection)) return ctx.fail(`Unknown objection "${args.objection}".`);
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        text = LiveTrial.logObjection(caseData, { objection: args.objection, by: args.by, ruling: args.ruling, witness: person ? person.id : "", note: args.text || "" }).text;
      } else {
        if (!String(args.text || "").trim()) return ctx.fail("Give the note's text.");
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        text = LiveTrial.addNote(caseData, { witness: person ? person.id : "", text: args.text }).text;
      }
      saveCaseState();
      if (typeof renderLiveTrial === "function") renderLiveTrial();
      return { result: { ok: true, logged: text }, step: { text: `Trial log: ${text}` } };
    }
  });
})();
