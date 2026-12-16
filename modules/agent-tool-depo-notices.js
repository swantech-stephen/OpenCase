// Agent tool for taking a deposition, the same as the Take a deposition window (open-depo-notices.js).
(function () {
  AgentTools.register({
    name: "plan_deposition",
    description: "Plans a deposition to take: who (the other party, a witness outside the case, or a company with topics), when, where or by video, how it's recorded, " +
      "and documents to bring, like the Take a deposition window. With no deponent it lists the depositions and each one's checklist. draft: true writes the Notice of Deposition. Nothing is served.",
    parameters: { type: "object", properties: {
      deponent: { type: "string" }, kind: { type: "string", enum: Object.keys(DepoNotices.KINDS) },
      date: { type: "string", description: "YYYY-MM-DD" }, time: { type: "string", description: "HH:MM" },
      place: { type: "string" }, remote: { type: "boolean" }, method: { type: "string", enum: Object.keys(DepoNotices.METHODS) },
      topics: { type: "array", items: { type: "string" }, description: "For a company: the matters it must testify about" },
      documents: { type: "array", items: { type: "string" } }, draft: { type: "boolean" } } },
    edits: true,
    guide: "plan_deposition lists or adds depositions to take, with what each still needs, and drafts the Notice of Deposition; it serves nothing.",
    run: async (args, ctx) => {
      const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      if (!args.deponent) {
        return { result: { ok: true, depositions: DepoNotices.list(caseData).map(n => ({ id: n.id, deponent: n.deponent, kind: n.kind, date: n.date, status: n.status,
          todo: DepoNotices.checklist(caseData, n, { today }).filter(c => !c.ok).map(c => c.text) })) } };
      }
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const { draft, ...fields } = args;
      const res = DepoNotices.add(caseData, fields);
      if (res.error) return ctx.fail(res.error);
      if (draft) draftDepoNotice(res.notice.id);
      saveCaseState();
      return { result: { ok: true, id: res.notice.id, drafted: !!draft, todo: DepoNotices.checklist(caseData, res.notice, { today }).filter(c => !c.ok).map(c => c.text) },
        step: { text: `Deposition of ${res.notice.deponent}` } };
    }
  });
})();
