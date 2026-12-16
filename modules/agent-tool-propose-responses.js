// Agent tool: propose_responses. When the agent (or one of its subagents) finds a response while reading the
// documents, it leaves it under its request as a suggestion, the same Accept / Dismiss box the Find response
// button shows (find-item-response.js). No dialog opens, so subagents can use it while others run. A response is
// only taken when it is word for word on the page it names; the rest come back to the agent to fix.
(function () {
  const KINDS = { admissions: "timeline", interrogatories: "interrogatories", documentRequests: "documentRequests" };
  const MAX = 60;
  const str = v => (v == null ? "" : String(v));

  // The request a proposal names: its event number for admissions (as in the chronology), its request number otherwise
  // Each side numbers its own requests, so "No. 2" can be ours and theirs: `whose` ("ours" / "theirs") picks one,
  // and without it two matches are refused rather than guessed (-2)
  function itemFor(kind, number, whose) {
    const list = caseData[ResponseFinder.kindInfo(kind).listKey] || [];
    const n = parseInt(number, 10);
    if (!(n > 0)) return -1;
    if (kind === "admissions") return list[n - 1] && typeof list[n - 1] === "object" ? n - 1 : -1;
    const want = str(whose).toLowerCase().replace(/^(our|their)$/, "$1s");
    const hits = [];
    list.forEach((item, idx) => {
      if (!item || typeof item !== "object" || ResponseFinder.numberOf(caseData, kind, idx) !== n) return;
      const ours = PartySide.isOurs(item, caseData.partyRole);
      if (want === "ours" && !ours) return;
      if (want === "theirs" && ours) return;
      hits.push(idx);
    });
    return hits.length === 1 ? hits[0] : hits.length > 1 ? -2 : -1;
  }

  AgentTools.register({
    name: "propose_responses",
    description: "Leaves responses you found in the documents under their requests as suggestions for the user to Accept or Dismiss (the same box Find response shows). " +
      "Use it whenever you or a subagent find a response while reading; a summary alone adds nothing. Each response must be copied word for word from the page you name.",
    parameters: {
      type: "object",
      properties: {
        kind: { type: "string", enum: Object.keys(KINDS), description: "admissions (chronology facts and requests for admission), interrogatories or documentRequests." },
        responses: {
          type: "array",
          description: "One per request.",
          items: {
            type: "object",
            properties: {
              number: { type: "integer", description: "The event number for admissions (as in the chronology), the request number otherwise." },
              side: { type: "string", enum: ["ours", "theirs"], description: "Whose request it is (\"Our\" or \"Their\" in the case summary). Needed when both sides have a request with this number." },
              response: { type: "string", description: "The whole response, word for word from the page." },
              status: { type: "string", description: "Admitted / Denied for admissions; Answered, Objected, Produced… otherwise." },
              page: { type: "string", description: "The page it is on, as labelled when read, e.g. \"Discovery 2, Pg 3\"." },
              reason: { type: "string", description: "One sentence: how you know it answers this request." }
            },
            required: ["number", "response", "page"]
          }
        },
        accept: { type: "boolean", description: "Write them in now instead of leaving them for review. Only when the user asked." }
      },
      required: ["kind", "responses"]
    },
    guide: "When you or a subagent find a response while reading, record it with propose_responses (kind, number, side when both sides have that number, the response word for word, the page). It shows under the request for the user to accept; never only report found responses in text.",
    run: async (args, ctx) => {
      const kind = str(args.kind);
      if (!KINDS[kind]) return ctx.fail(`kind must be one of ${Object.keys(KINDS).join(", ")}.`);
      const given = Array.isArray(args.responses) ? args.responses.slice(0, MAX) : [];
      if (!given.length) return ctx.fail("Give at least one response.");
      const pages = ResponseFinder.allPages(caseData);
      const statuses = ResponseFinder.kindInfo(kind).statuses;
      const proposed = [];
      const rejected = [];
      let accepted = 0;
      if (args.accept) { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      for (const r of given) {
        const idx = itemFor(kind, r && r.number, r && r.side);
        if (idx === -2) { rejected.push({ number: r.number, why: `Both sides have a request No. ${r.number}. Say side: "ours" or "theirs".` }); continue; }
        const item = idx >= 0 ? caseData[ResponseFinder.kindInfo(kind).listKey][idx] : null;
        if (!item) { rejected.push({ number: r && r.number, why: "No request with that number in the case." }); continue; }
        const reply = ResponseFinder.normalizeReply({ found: true, response: str(r.response).trim(), status: str(r.status), page: str(r.page), reason: str(r.reason) }, kind, pages);
        if (!reply.found) { rejected.push({ number: r.number, why: "The response is empty." }); continue; }
        const page = ResponseFinder.locateQuote(pages, reply.response, reply.page || str(r.page));
        if (!page) { rejected.push({ number: r.number, why: `Not word for word on ${str(r.page) || "any page"}. Read the page and copy it exactly.` }); continue; }
        const suggestion = { ...reply, page, status: statuses.includes(reply.status) ? reply.status : statuses[0] };
        if (args.accept && !item.filed) {
          ResponseFinder.apply(caseData, kind, idx, suggestion);
          responseFinderJobs.delete(item);
          accepted++;
        } else {
          responseFinderJobs.set(item, { kind, state: "found", suggestion, agent: 0 });
          if (typeof keepFoundResponse === "function") keepFoundResponse(item, kind, suggestion);
        }
        proposed.push({ number: r.number, page });
      }
      if (accepted) saveCaseState();
      renderAll();
      const waiting = proposed.length - accepted;
      const label = kind === "admissions" ? "fact" : (DISCOVERY_SETS[kind] ? DISCOVERY_SETS[kind].itemLabel.toLowerCase() : "request");
      const text = proposed.length
        ? `${accepted ? `Filled in ${accepted}` : `Suggested ${waiting}`} response${proposed.length === 1 ? "" : "s"} to ${label}s${waiting && !accepted ? ": review each under its request" : ""}${rejected.length ? ` (${rejected.length} not word for word, sent back)` : ""}`
        : `No responses suggested: ${rejected.length} not word for word on the page named`;
      if (proposed.length) logAI("Agent: Responses", text);
      return { result: { ok: proposed.length > 0, suggested: waiting, accepted, rejected, note: waiting ? "They wait under each request with Accept and Dismiss." : "" }, step: { text } };
    }
  });
})();
