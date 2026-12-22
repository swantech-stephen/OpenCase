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
      "whether the user decided it or it was read from the wording, and any AI suggestion waiting. A long list comes a page at a time, with a count of each rating first.",
    parameters: { type: "object", properties: { deficientOnly: { type: "boolean" }, rating: { type: "string", description: "Only this rating, e.g. evasive" }, ...ToolRouter.PAGE_ARGS } },
    edits: false,
    guide: "For which of their discovery responses are deficient, call list_deficiencies.",
    run: async (args) => {
      const want = String(args.rating || "").trim().toLowerCase();
      const all = (args.deficientOnly ? Deficiencies.deficient(caseData) : Deficiencies.rows(caseData)).map(r => ({
        request: r.label, text: r.text, response: r.response || "(none)", rating: r.status || "not rated", decided: r.decided,
        why: r.note || r.auto.reason, suggestion: r.suggestion ? `${r.suggestion.status}: ${r.suggestion.reason}` : ""
      }));
      const ratings = {};
      all.forEach(r => { ratings[r.rating] = (ratings[r.rating] || 0) + 1; });
      const { rows, info } = ToolRouter.page(want ? all.filter(r => r.rating.toLowerCase() === want) : all, args,
        { limit: 20, tool: "list_deficiencies", noun: "responses", text: r => `${r.request} ${r.text} ${r.response} ${r.rating} ${r.why}` });
      return { result: { ratings, ...info, rows }, step: { text: `Read ${rows.length} of their ${all.length} responses` } };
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
    name: "check_late_responses",
    description: "Which of their discovery responses came in late (after the due date, counting any agreed extension), and what that may mean: " +
      "objections possibly waived, requests for admission possibly admitted. Can record the date on a response's certificate.",
    parameters: {
      type: "object",
      properties: {
        set: { type: "array", description: "Optional: record the date on each response's certificate.", items: { type: "object", properties: {
          request: { type: "string", description: "As list_deficiencies names it, e.g. 'Interrog. 3'." }, servedOn: { type: "string", description: "YYYY-MM-DD" } }, required: ["request", "servedOn"] } }
      }
    },
    edits: true,
    guide: "For discovery responses that came in late (waived objections, deemed admissions), call check_late_responses.",
    run: async (args, ctx) => {
      const sets = Array.isArray(args.set) ? args.set : [];
      const recorded = [];
      if (sets.length) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        for (const s of sets) {
          const row = rowOf(s.request);
          if (row && Deficiencies.setRespondedOn(caseData, row.key, s.servedOn)) recorded.push(row.label);
        }
        if (recorded.length) { saveCaseState(); if (typeof renderDeficiencies === "function") renderDeficiencies(); }
      }
      const late = Deficiencies.late(caseData, { law: docLawId() }).map(r => ({ request: r.label, due: r.late.due, servedOn: r.late.respondedOn, daysLate: r.late.daysLate, objections: r.late.objections, rule: r.late.rule, what: r.late.text }));
      const unknown = Deficiencies.rows(caseData).filter(r => r.response && !r.respondedOn).map(r => r.label);
      return {
        result: { late, recorded, servedDateUnknown: unknown, note: "Ask the user whether they agreed to any extension before calling a response late; a court can excuse lateness for good cause." },
        step: { text: `${late.length} late response${late.length === 1 ? "" : "s"}${recorded.length ? `; recorded ${recorded.length} served date${recorded.length === 1 ? "" : "s"}` : ""}` }
      };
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
      if (!Deficiencies.deficient(caseData).length && (args.document === "motion" || !TheirSignatures.problems(caseData, { law: docLawId() }).length)) return ctx.fail("No responses are rated deficient yet.");
      const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
      const n = args.document === "motion" ? makeMotionToCompel() : makeDeficiencyNotice();
      const text = `Drafted the ${args.document === "motion" ? "motion to compel" : "deficiency letter"} (${n} response${n === 1 ? "" : "s"})`;
      return { result: { ok: true, responses: n }, step: { text } };
    }
  });
})();
