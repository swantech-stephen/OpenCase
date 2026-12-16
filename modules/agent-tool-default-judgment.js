// Agent tool: default_judgment (issue #454). The Default panel: whether the answer deadline passed with no answer,
// and the steps toward a default with their rules; can record a step as done.
AgentTools.register({
  name: "default_judgment",
  description: "Default when the other side never answered the complaint: the answer deadline from the service log, whether it passed with no answer, and the steps (entry of default, military-service affidavit, default judgment) with their rules. Can record a step's date.",
  parameters: { type: "object", properties: {
    mark: { type: "string", enum: ["entryRequested", "entered", "military", "judgmentMoved"], description: "Record this step as done" },
    date: { type: "string", description: "YYYY-MM-DD the step was done" }
  } },
  edits: true,
  guide: "default_judgment: whether the defendant is in default and the next default step. Drafts: Request for Entry of Default and Motion for Default Judgment (Documents).",
  run: async (args, ctx) => {
    if (args.mark) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(args.date || ""))) return ctx.fail("Give the date as YYYY-MM-DD.");
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      DefaultJudgment.mark(caseData, args.mark, args.date);
      saveCaseState();
    }
    const s = DefaultJudgment.status(caseData);
    if (!s.applies) return { result: s.reason, step: "Default: doesn't apply yet" };
    return {
      result: {
        answer_due: s.due || "unknown", missed: s.missed, closed: s.closed ? s.answer : undefined,
        served: s.served.map(x => `${x.party} on ${x.on}`),
        steps: s.steps.map(st => `${st.title}${st.cite ? ` (${st.cite})` : ""}: ${st.notNeeded ? "not needed" : st.done ? "done" : "to do"}. ${st.detail}`),
        note: "Rules entered from memory; tell the user to check them against the court's rules."
      },
      step: `Default: ${s.closed ? "closed, they answered" : s.missed ? "answer deadline passed" : "answer not late yet"}`
    };
  }
});
