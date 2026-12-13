// Agent tools: ingest_complaint and read_answer. The agent's way to press Ingest on the complaint
// (ingest-complaint.js) and Read the answer (read-the-answer.js): each opens the same review for the user, and
// only what the user applies changes the case. Offered to the main agent only, not to subagents: a review is
// one decision for the user, not one per task.
(function () {
  const ask = ({ name, description, guide, start }) => AgentTools.register({
    name, description, guide, subagents: false,
    parameters: { type: "object", properties: {} },
    run: async (args, ctx) => {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      const before = JSON.stringify([caseData.timeline, caseData.counts, caseData.caseInfo]);
      const problem = await start();
      if (problem) return ctx.fail(problem);
      const changed = JSON.stringify([caseData.timeline, caseData.counts, caseData.caseInfo]) !== before;
      const text = `${description.split(":")[0]}: ${changed ? "the user applied changes" : "nothing applied"}`;
      return { result: { ok: true, changed, note: changed ? "Read get_timeline / get_case_overview for what changed." : "The user applied nothing, or cancelled." }, step: { text } };
    }
  });

  ask({
    name: "ingest_complaint",
    description: "Ingest the complaint: reads its numbered allegations into chronology facts (each marked with its paragraph), its counts and the caption, and opens the review for the user.",
    guide: "When the case has a complaint but no facts from it (or the user asks), ingest_complaint; the user reviews what it found.",
    start: async () => {
      if (!CaseDocs.complaint(caseData)?.pages?.length) return "The case has no complaint. Ask the user to upload it and set its category to Complaint.";
      await ingestComplaint();
      return "";
    }
  });

  ask({
    name: "read_answer",
    description: "Read the answer: matches the defendant's answer to the chronology facts (by complaint paragraph where it can) and counts, and opens the review for the user.",
    guide: "When the answer hasn't been read into the case (facts still Pending) or the user asks, read_answer; ingest the complaint first if facts aren't marked with paragraphs.",
    start: async () => {
      if (!CaseDocs.answer(caseData)?.pages?.length) return "The case has no answer. Ask the user to upload it.";
      if (!aiAvailable) return "No AI model is connected.";
      await readTheAnswer();
      return "";
    }
  });
})();
