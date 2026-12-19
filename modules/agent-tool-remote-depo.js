// Agent tool for remote depositions (#716): same terms, warnings, drafts and checklist as the window.
(function () {
  AgentTools.register({
    name: "remote_deposition",
    description: "Take or attend a deposition remotely by Zoom, video or phone: set the terms (platform, exhibits, court reporter, recording, who attends), track whether the other side agreed, " +
      "draft the stipulation for a remote deposition or the motion if they refuse, and the checklist for the day.",
    parameters: {
      type: "object",
      properties: {
        id: { type: "string", description: "Remote deposition id (RD1…) to change; omit to add one" },
        noticeId: { type: "string", description: "A deposition from Take a deposition (DN1…) to add" },
        deponent: { type: "string" }, date: { type: "string", description: "YYYY-MM-DD" }, time: { type: "string", description: "HH:MM" }, timeZone: { type: "string" },
        platform: { type: "string", enum: Object.keys(RemoteDepo.PLATFORMS) }, exhibits: { type: "string", enum: Object.keys(RemoteDepo.EXHIBITS) },
        officer: { type: "string", enum: Object.keys(RemoteDepo.OFFICER) }, recording: { type: "string", enum: Object.keys(RemoteDepo.RECORDING) },
        attendees: { type: "string" }, interpreter: { type: "string" },
        agreement: { type: "string", enum: Object.keys(RemoteDepo.AGREEMENT) }, askedOn: { type: "string" }, motionFiledOn: { type: "string" }, outcome: { type: "string", enum: Object.keys(RemoteDepo.OUTCOMES) },
        draft: { type: "string", enum: ["stipulation", "motion"] }
      }
    },
    edits: true,
    subagents: true,
    guide: "For a deposition by video or phone, use remote_deposition to set the terms and draft the stipulation or motion.",
    run: async (args, ctx) => {
      const R = RemoteDepo, keys = ["noticeId", "deponent", "date", "time", "timeZone", "platform", "exhibits", "officer", "recording", "attendees", "interpreter", "agreement", "askedOn", "motionFiledOn", "outcome"];
      const fields = Object.fromEntries(keys.filter(k => args[k] != null).map(k => [k, args[k]]));
      let id = args.id || "", drafted = null;
      if (Object.keys(fields).length || args.draft) {
        if (!id && !fields.deponent && !fields.noticeId && args.draft) return ctx.fail("Say which remote deposition (id) to draft for.");
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        const r = id ? R.edit(caseData, id, fields) : R.add(caseData, fields);
        if (r.error) return ctx.fail(r.error);
        id = r.depo.id;
        if (args.draft) drafted = draftRemoteDepo(id, args.draft);
        saveCaseState();
      }
      const o = lawPartyOpts(), d = id ? R.find(caseData, id) : null;
      return { result: { depositions: R.list(caseData).map(x => ({ id: x.id, deponent: x.deponent, date: x.date, agreement: x.agreement })),
        noticed: (caseData.depoNotices || []).map(n => ({ id: n.id, deponent: n.deponent, date: n.date })), depo: d,
        warnings: d ? R.warnings(caseData, d, o) : [], dayChecklist: d ? R.DAY.map(x => ({ ...x, done: d.done.includes(x.key) })) : [], drafted,
        note: "Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted: ${drafted.title}` : d ? `Set the remote deposition of ${d.deponent}` : "Listed remote depositions" } };
    }
  });
})();
