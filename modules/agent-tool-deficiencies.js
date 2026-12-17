// Agent tools for the discovery deficiency tracker (issue #274): the same ratings, AI review, letter and motion as
// Case → Discovery deficiencies (open-deficiencies.js).
(function () {
  const rowOf = ref => {
    const want = String(ref || "").trim().toLowerCase().replace(/^our\s+/, "").replace(/\binterrogatory\b/, "interrog.").replace(/\s+/g, " ");
    return Deficiencies.rows(caseData).find(r => r.key.toLowerCase() === want || r.label.toLowerCase() === want) || null;
  };

  AgentTools.register({
    name: "list_deficiencies",
    description: "Their response to each of our discovery requests, with its rating (complete, incomplete, evasive, objection = objections only, none = no response), " +
      "whether the user decided it or it was read from the wording, and any AI suggestion waiting.",
    parameters: { type: "object", properties: { deficientOnly: { type: "boolean" } } },
    edits: false,
    guide: "For which of their discovery responses are deficient, call list_deficiencies.",
    run: async (args) => {
      const rows = (args.deficientOnly ? Deficiencies.deficient(caseData) : Deficiencies.rows(caseData)).map(r => ({
        request: r.label, text: r.text, response: r.response || "(none)", rating: r.status || "not rated", decided: r.decided,
        why: r.note || r.auto.reason, suggestion: r.suggestion ? `${r.suggestion.status}: ${r.suggestion.reason}` : ""
      }));
      return { result: { rows }, step: { text: `Read ${rows.length} of their responses` } };
    }
  });

  AgentTools.register({
    name: "rate_deficiency",
    description: "Rate their response to one of our requests, as a person would in Discovery deficiencies. Without accept: true the rating waits as a " +
      "suggestion the user accepts or dismisses; with accept: true (only when the user says so) it's set.",
    parameters: {
      type: "object",
      properties: {
        request: { type: "string", description: "As list_deficiencies names it, e.g. 'Interrog. 3', 'RFP 2', 'RFA 5'." },
        status: { type: "string", enum: Object.keys(Deficiencies.STATUSES) },
        reason: { type: "string", description: "What is missing or evasive; this goes in the letter." },
        accept: { type: "boolean" }
      },
      required: ["request", "status", "reason"]
    },
    edits: true,
    guide: "To rate their discovery responses, rate_deficiency each (suggestions unless the user says to set them).",
    run: async (args, ctx) => {
      const row = rowOf(args.request);
      if (!row) return ctx.fail(`No request "${args.request}" of ours. Call list_deficiencies for the names.`);
      const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
      const ok = args.accept ? Deficiencies.set(caseData, row.key, { status: args.status, note: args.reason }) : Deficiencies.suggest(caseData, row.key, { status: args.status, reason: args.reason });
      if (!ok) return ctx.fail("Couldn't rate it.");
      saveCaseState();
      if (typeof renderDeficiencies === "function") renderDeficiencies();
      const text = `${args.accept ? "Rated" : "Suggested"} ${row.label}: ${Deficiencies.STATUSES[args.status]}`;
      return { result: { ok: true, request: row.label, status: args.status, accepted: !!args.accept }, step: { text } };
    }
  });

  AgentTools.register({
    name: "draft_deficiency_documents",
    description: "Draft the meet-and-confer letter (logged in Correspondence and conferences) or the motion to compel, from the responses rated deficient. The letter also asks for any missing signature, verification or certificate of service.",
    parameters: { type: "object", properties: { document: { type: "string", enum: ["letter", "motion"] } }, required: ["document"] },
    edits: true,
    subagents: false,
    guide: "Once their deficient responses are rated, draft_deficiency_documents the letter, then (after the conference) the motion to compel.",
    run: async (args, ctx) => {
      if (!Deficiencies.deficient(caseData).length && (args.document === "motion" || !TheirSignatures.problems(caseData, { law: defLaw() }).length)) return ctx.fail("No responses are rated deficient yet.");
      const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
      const n = args.document === "motion" ? makeMotionToCompel() : makeDeficiencyNotice();
      const text = `Drafted the ${args.document === "motion" ? "motion to compel" : "deficiency letter"} (${n} response${n === 1 ? "" : "s"})`;
      return { result: { ok: true, responses: n }, step: { text } };
    }
  });
})();
