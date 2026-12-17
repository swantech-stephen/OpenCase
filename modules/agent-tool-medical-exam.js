// Agent tool for medical and mental examinations (#659): the same exams, conditions and drafts as the window.
(function () {
  AgentTools.register({
    name: "plan_medical_exam",
    rules: ["US", "GA"],
    description: "When the other side wants a physical or mental examination of a party (Rule 35, IME): records the exam and its conditions (examiner, date, " +
      "place, length, scope, tests, who may attend, recording), says what isn't settled, and drafts a stipulation, a motion for a protective order or the request for the examiner's report.",
    parameters: {
      type: "object",
      properties: {
        exam: { type: "string", description: "Exam id (ME1). Omit with examinee to add one; omit both to list." },
        examinee: { type: "string" }, examiner: { type: "string" }, specialty: { type: "string" },
        kind: { type: "string", enum: ["physical", "mental"] },
        status: { type: "string", enum: ["requested", "agreed", "ordered", "objected", "done"] },
        condition: { type: "string" }, date: { type: "string" }, time: { type: "string" }, place: { type: "string" }, hours: { type: "number" },
        scope: { type: "string" }, tests: { type: "string" }, observer: { type: "string" }, recording: { type: "boolean" },
        reportRequestedOn: { type: "string" }, reportReceivedOn: { type: "string" },
        draft: { type: "string", enum: ["stipulation", "motion", "report"] },
        reasons: { type: "string", description: "Why the exam should be limited, for the motion" }
      }
    },
    edits: true,
    subagents: true,
    guide: "For a requested physical or mental examination (Rule 35, IME), use plan_medical_exam.",
    run: async (args, ctx) => {
      const keys = ["examinee", "examiner", "specialty", "kind", "status", "condition", "date", "time", "place", "hours", "scope", "tests", "observer", "recording", "reportRequestedOn", "reportReceivedOn"];
      const view = e => ({ ...e, missing: MedicalExam.missing(e) });
      if (!args.exam && !args.examinee) return { result: { exams: MedicalExam.list(caseData).map(view) }, step: { text: "Listed exams" } };
      const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
      const fields = Object.fromEntries(keys.filter(k => args[k] != null).map(k => [k, args[k]]));
      const out = args.exam ? MedicalExam.edit(caseData, args.exam, fields) : MedicalExam.add(caseData, fields);
      if (out.error) return ctx.fail(out.error);
      saveCaseState();
      const drafted = args.draft ? draftMedicalExam(out.exam.id, args.draft, args.reasons || "") : null;
      return { result: { ...view(out.exam), drafted, note: "Check your court's rules. Drafts only; this is information, not legal advice." },
        step: { text: drafted ? `Drafted ${drafted.title}` : `${out.exam.id}: exam of ${out.exam.examinee}` } };
    }
  });
})();
