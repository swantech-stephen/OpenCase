// Function Module: find-item-response
// The Find response button on each request for admission (chronology), interrogatory and request for
// production: searches the case's documents for that request's response with the AI and suggests it as an edit
// to accept or dismiss. Several can be started at once; they run as subagents in the shared pool (agent-pool.js),
// as many at a time as AI settings → Subagents running at once allows across every feature, and the rest wait.
// The agent's find_responses tool (agent-tool-find-responses.js) starts the same searches.

const RF_KIND_OF = { timeline: "admissions", interrogatories: "interrogatories", documentRequests: "documentRequests" };
const rfKind = (category) => RF_KIND_OF[category] || category;
const rfList = (kind) => caseData[ResponseFinder.kindInfo(kind).listKey] || [];

// Starting a search on every request at once (the night shift, the agent's find_responses, "all" buttons) changes
// hundreds of rows in one go. The list is drawn at once for the first change and once more for the rest, not once
// per row: on a case with 1,500 facts that was minutes with the tab frozen.
const rfDraw = {};
function rfRerender(kind) {
  if (!rfDraw[kind]) {
    rfDraw[kind] = RenderScheduler.createCoalescer(() => { if (kind === "admissions") renderTimeline(); else renderDiscoverySet(kind); }, fn => setTimeout(fn, 60));
  }
  rfDraw[kind].request();
}

/**
 * Starts (or queues) the search for one request's response. Resolves with the finished job ({ state: "found" |
 * "none" | "error", suggestion?, reason? }) when it's done, or null when there is nothing to search. `outside`
 * runs it without a pool slot, for a caller that already holds one (a chat subagent).
 */
/**
 * The item's search or suggestion. A found suggestion is also kept on the item (item.foundResponse), so it is
 * still waiting under the request after the page reloads (a night shift's results, say) until accepted or dismissed.
 */
function rfJob(item) {
  if (!item || typeof item !== "object") return null;
  const job = responseFinderJobs.get(item);
  if (job) return job;
  const kept = item.foundResponse;
  if (!kept || !kept.suggestion || !kept.suggestion.response) return null;
  const restored = { kind: kept.kind || "", state: "found", suggestion: kept.suggestion, agent: 0, restored: true };
  responseFinderJobs.set(item, restored);
  return restored;
}
window.findResponseJob = rfJob;

/** Keeps (or with null, drops) the suggestion on the item itself */
window.keepFoundResponse = function keepFoundResponse(item, kind, suggestion) {
  if (!item || typeof item !== "object") return;
  if (suggestion) item.foundResponse = { kind, suggestion, at: new Date().toISOString() };
  else delete item.foundResponse;
};

window.findItemResponse = function findItemResponse(category, idx, { outside = false } = {}) {
  const kind = rfKind(category);
  const item = rfList(kind)[idx];
  if (!item || typeof item !== "object") return Promise.resolve(null);
  const have = responseFinderJobs.get(item);
  if (have && (have.state === "queued" || have.state === "running")) return have.promise;
  const job = { kind, state: "queued", queuedAt: Date.now() };
  responseFinderJobs.set(item, job);
  rfRerender(kind);
  const number = ResponseFinder.numberOf(caseData, kind, idx);
  const what = number ? `${DISCOVERY_SETS[kind] ? DISCOVERY_SETS[kind].itemLabel : "Request for admission"} No. ${number}` : `"${ResponseFinder.kindInfo(kind).textOf(item).slice(0, 40)}…"`;
  const jid = typeof journalBegin === "function" ? journalBegin("find-response", { category, idx, text: ResponseFinder.kindInfo(kind).textOf(item).slice(0, 160) }, `Find response · ${what}`) : null;
  job.promise = agentPool.run(ctx => { job.signal = ctx.signal; return rfRun(item, job); }, { label: `Find response · ${what}`, group: "find-response", outside, onStop: () => { job.stopped = true; } })
    .finally(() => { if (jid) journalEnd(jid); })
    .then(() => {
      // Stopped before its turn: forget it, so the button works again
      if (responseFinderJobs.get(item) === job && job.state === "queued") { responseFinderJobs.delete(item); rfRerender(kind); return null; }
      return job;
    });
  return job.promise;
};

async function rfRun(item, job) {
  const { kind } = job;
  if (responseFinderJobs.get(item) !== job) return; // dismissed while it waited
  job.state = "running";
  job.agent = (window.responseFinderCount = (window.responseFinderCount || 0) + 1);
  rfRerender(kind);
  const finish = (patch) => {
    if (responseFinderJobs.get(item) !== job) return; // dismissed while it ran
    Object.assign(job, patch);
    if (patch.state === "found") {
      if (patch.suggestion && !patch.suggestion.model && typeof activeAiModel === "function") patch.suggestion = { ...patch.suggestion, model: activeAiModel() };
      keepFoundResponse(item, kind, patch.suggestion);
      saveCaseState();
    }
    rfRerender(kind);
  };
  try {
    const idx = rfList(kind).indexOf(item);
    if (idx < 0) { responseFinderJobs.delete(item); return; }
    // The answer's response to the fact's complaint paragraph, read by rules, is only a lead for the subagent:
    // the paragraph may have been matched to the fact by wording, and wrongly
    const lead = ResponseFinder.byParagraph(caseData, kind, idx);
    const known = kind === "admissions" && Number.isInteger(Number(item.complaintParagraph)) && Number(item.complaintParagraph) > 0;
    const pages = ResponseFinder.candidatePages(caseData, kind, idx);
    if (!DocBrowser.documents(caseData).length) { finish({ state: "none", reason: "The case has no documents to search. Upload the filed responses first." }); return; }
    await checkAiAvailability();
    if (!aiAvailable) {
      // Without the AI, the rules' reading is offered only when complaint ingest tied the fact to its paragraph
      if (lead && known) finish({ state: "found", suggestion: lead });
      else finish({ state: "error", reason: "No AI model is connected (AI settings)." });
      return;
    }
    // The AI looks through the documents itself: lists them, skims and reads the ones it picks
    const browsed = await rfBrowse(kind, idx, job, pages, lead).catch(err => ({ error: err }));
    if (job.stopped) { finish({ state: "none", reason: "Stopped." }); return; }
    if (browsed.found) { finish({ state: "found", suggestion: await rfSecondReading(kind, idx, job, browsed.found, pages) }); return; }
    if (browsed.none) { finish({ state: "none", reason: browsed.none, searched: browsed.searched }); return; }
    // The model couldn't browse (no tool use, or an error): send it the likeliest pages instead
    job.activity = "";
    if (!pages.length) { finish({ state: "none", reason: "No page in the case's documents mentions this request. Upload the filed responses first." }); return; }
    const number = ResponseFinder.numberOf(caseData, kind, idx);
    const reply = await streamFetchJSON({
      model: MODEL_NAME,
      messages: rfLearn(kind, idx, ResponseFinder.buildMessages(caseData, kind, idx, pages)),
      temperature: 0.1,
      response_format: ResponseFinder.buildSchema(kind)
    }, number
      ? `Finding the response to ${DISCOVERY_SETS[kind] ? DISCOVERY_SETS[kind].itemLabel : "Request for admission"} No. ${number}`
      : `Finding the response to "${ResponseFinder.kindInfo(kind).textOf(item).slice(0, 50)}${ResponseFinder.kindInfo(kind).textOf(item).length > 50 ? "…" : ""}"`, { signal: job.signal });
    const found = ResponseFinder.verifiedReply(reply, kind, pages);
    finish(found.found ? { state: "found", suggestion: await rfSecondReading(kind, idx, job, found, pages) } : { state: "none", reason: found.reason, searched: pages.map(p => p.label) });
  } catch (err) {
    finish({ state: job.stopped ? "none" : "error", reason: job.stopped ? "Stopped." : (err && err.message ? err.message : "AI error") });
  }
}

/**
 * A second reading (#453, AI settings → Second reading): a second model (or the same one, with a fresh prompt)
 * reads the page the first one quoted, and the likeliest pages, for the same request. The suggestion comes back
 * with `check`: confirmed when the two agree, or both readings for the person to pick from. A failed check leaves
 * the suggestion as it was, saying so.
 */
async function rfSecondReading(kind, idx, job, first, likely) {
  const cfg = SecondCheck.settings(aiSettings);
  if (!cfg.on || job.stopped) return first;
  job.activity = "a second model is checking what was read";
  rfRerender(kind);
  const all = ResponseFinder.allPages(caseData);
  const cited = all.find(p => p.label === first.page);
  const pages = [...(cited ? [cited] : []), ...likely.filter(p => !cited || p.label !== cited.label)].slice(0, 4);
  const model = cfg.model || (typeof activeAiModel === "function" ? activeAiModel() : MODEL_NAME);
  try {
    const reply = await streamFetchJSON({
      model,
      messages: ResponseFinder.buildMessages(caseData, kind, idx, pages),
      temperature: 0,
      response_format: ResponseFinder.buildSchema(kind)
    }, `Second reading (${model})`, { signal: job.signal, model: cfg.model });
    const second = ResponseFinder.verifiedReply(reply, kind, pages);
    return { ...first, check: SecondCheck.record(first, second, { model }) };
  } catch (err) {
    if (job.stopped) return first;
    return { ...first, check: { failed: true, why: `The second reading failed: ${err && err.message ? err.message : "AI error"}`, model } };
  }
}

/**
 * The AI browses the case's documents for the response (DocBrowser, browse-documents.js). Resolves with
 * { found: suggestion } or { none: reason, searched } when it answered, or {} when it never did.
 */
async function rfBrowse(kind, idx, job, likely, lead) {
  const [system, user] = rfLearn(kind, idx, ResponseFinder.buildMessages(caseData, kind, idx, []));
  const hint = lead
    ? `\n\nA lead, not an answer: ${lead.page} appears to respond to Complaint ¶${(lead.reason.match(/¶(\d+)/) || [])[1] || "?"}: "${lead.response.slice(0, 400)}". That paragraph was matched to this fact automatically and may be the wrong one. Read the complaint's paragraph and the answer yourself, and use it only if that paragraph really is this fact.`
    : "";
  const schema = ResponseFinder.buildSchema(kind).json_schema.schema;
  // With search by meaning on, the pages closest to the request in meaning are offered as a start too
  let near = [];
  if (typeof meaningAvailable === "function" && meaningAvailable()) {
    const info = ResponseFinder.kindInfo(kind);
    const item = (caseData[info.listKey] || [])[idx];
    const asked = item ? info.textOf(item) : "";
    if (asked) near = await meaningSearch(asked, { max: 3, signal: job.signal }).then(r => r.hits.map(h => h.page)).catch(() => []);
  }
  const out = await browseDocuments({
    signal: job.signal,
    job: "find",
    system: system.content.replace(/\nReply with JSON only\.$/, ""),
    user: user.content.trim() + hint,
    seed: [...new Set([...(lead && lead.page !== "Answer" ? [lead.page] : []), ...likely.map(p => p.label), ...near])],
    answer: { name: "give_response", description: "Gives the response you found, copied word for word, or found: false when no document has it.", schema },
    stopped: () => !!job.stopped,
    onStep: (text) => { job.activity = text; rfRerender(kind); }
  });
  if (!out.answer) return {};
  const searched = out.read.map(p => p.label);
  // Only pages it actually read count; the quote must be on one of them, word for word
  const reply = ResponseFinder.normalizeReply(out.answer, kind, out.read);
  if (!reply.found) return { none: reply.reason, searched };
  const page = ResponseFinder.locateQuote(out.read, reply.response, reply.page);
  if (!page) return out.read.length ? { none: "The AI's quote isn't word for word on any page it read, so it wasn't used.", searched } : {};
  return { found: { ...reply, page } };
}

/** The request's wording, for the feedback memory */
const rfAsked = (kind, item) => { try { return String(ResponseFinder.kindInfo(kind).textOf(item) || ""); } catch { return ""; } };

/** Adds the user's earlier accepted and dismissed answers as examples (feedback-memory.js; AI settings can turn it off) */
function rfLearn(kind, idx, messages) {
  if (typeof learnFromChoicesOn === "function" && !learnFromChoicesOn()) return messages;
  const item = rfList(kind)[idx];
  return item ? FeedbackMemory.withExamples(caseData, "find-response", rfAsked(kind, item), messages) : messages;
}

/** Remembers the user's decision on a suggestion */
function rfRemember(kind, item, suggestion, verdict) {
  if (!suggestion || !suggestion.response) return;
  FeedbackMemory.record(caseData, "find-response", { verdict, request: rfAsked(kind, item), answer: suggestion.response, page: suggestion.page || "", model: suggestion.model || (typeof activeAiModel === "function" ? activeAiModel() : "") });
}

/** Writes the suggestion to the request. */
window.acceptFoundResponse = function acceptFoundResponse(category, idx) {
  const kind = rfKind(category);
  const item = rfList(kind)[idx];
  const job = rfJob(item);
  if (!job || job.state !== "found") return;
  if (item.filed) { notify("This one is marked as filed. Unlock it first to change its response.", "error"); return; }
  ResponseFinder.apply(caseData, kind, idx, job.suggestion);
  rfRemember(kind, item, job.suggestion, "accepted");
  responseFinderJobs.delete(item);
  saveCaseState();
  renderAll();
  notify("Response filled in.");
};

window.dismissFoundResponse = function dismissFoundResponse(category, idx) {
  const kind = rfKind(category);
  const item = rfList(kind)[idx];
  if (!item) return;
  const job = rfJob(item);
  if (job && job.state === "found") rfRemember(kind, item, job.suggestion, "rejected");
  responseFinderJobs.delete(item);
  if (item.foundResponse) { keepFoundResponse(item, kind, null); saveCaseState(); }
  rfRerender(kind);
};

/** The person picks the second reading over the first (they disagreed). */
window.useSecondReading = function useSecondReading(category, idx) {
  const kind = rfKind(category);
  const item = rfList(kind)[idx];
  const job = item && responseFinderJobs.get(item);
  if (!job || job.state !== "found") return;
  job.suggestion = SecondCheck.useOther(job.suggestion);
  keepFoundResponse(item, kind, job.suggestion);
  saveCaseState();
  rfRerender(kind);
};

/** The second reading's result, under a suggestion */
function rfCheckHtml(category, idx, s) {
  const c = s && s.check;
  if (!c) return "";
  if (c.failed) return `<div class="find-response-check is-failed">${esc(c.why)}</div>`;
  if (c.agreed) return `<div class="find-response-check is-agreed" title="${esc(c.model ? `Checked by ${c.model}` : "")}">${icon("check")} Confirmed by 2 models</div>`;
  const o = c.other || {};
  return `<div class="find-response-check is-disagreed">
      <div><strong>${c.picked ? "You picked the second reading. The first one said:" : "The second reading disagrees."}</strong> ${c.picked ? "" : esc(c.why)}</div>
      ${o.found ? `<div class="find-response-other">
        <div class="find-response-head"><span class="badge">${esc(category === "timeline" ? (TIMELINE_STATUS_LABELS[o.status] || o.status) : o.status)}</span>
        ${o.page ? `<span class="find-response-muted">from</span> ${exhibitTagHtml(o.page)}` : ""}</div>
        <div class="find-response-text">${esc(o.response)}</div>
        ${c.picked ? "" : `<button type="button" class="btn btn-sm" onclick="useSecondReading('${category}', ${idx})">Use this reading instead</button>`}
      </div>` : `<div class="find-response-muted">${esc(o.reason || "")}</div>`}
      <div class="find-response-muted">Check the page before you accept${c.model ? ` · checked by ${esc(c.model)}` : ""}.</div>
    </div>`;
}

/** The magnifier button in an item's row actions. */
window.findResponseButtonHtml = function findResponseButtonHtml(category, idx, item) {
  const job = rfJob(item);
  const busy = job && (job.state === "queued" || job.state === "running");
  const what = category === "timeline" ? "this request for admission" : "this request";
  return `<button type="button" class="btn-action btn-icon find-response-btn ${busy ? "is-busy" : ""}" onclick="findItemResponse('${category}', ${idx})" ${busy ? "disabled" : ""} title="Find the response to ${what} in the case's documents">${icon("search", "Find response")}</button>`;
};

/** The search's progress or its suggestion, under the item. */
window.findResponseHtml = function findResponseHtml(category, idx, item) {
  const job = rfJob(item);
  if (!job) return "";
  const close = `<button type="button" class="btn-action btn-icon" onclick="dismissFoundResponse('${category}', ${idx})" title="Dismiss">✕</button>`;
  if (job.state === "queued") return `<div class="find-response is-waiting" role="status"><span class="find-response-dot"></span> Waiting for a free subagent…</div>`;
  if (job.state === "running") return `<div class="find-response is-running" role="status"><span class="find-response-dot"></span> Subagent ${job.agent} · ${job.activity ? esc(job.activity) : "searching the case's documents"}…</div>`;
  if (job.state === "none" || job.state === "error") {
    return `<div class="find-response ${job.state === "error" ? "is-error" : "is-none"}" role="status">
      <span>${job.state === "error" ? "Couldn't search" : "No response found"}: ${esc(job.reason || "")}${job.searched ? ` <span class="find-response-muted">(read ${job.searched.map(esc).join(", ")})</span>` : ""}</span>${close}</div>`;
  }
  const s = job.suggestion;
  const current = String(item.response || "").trim();
  return `
    <div class="find-response is-found" role="status">
      <div class="find-response-head">
        <strong>Suggested response</strong>
        <span class="badge">${esc(category === "timeline" ? (TIMELINE_STATUS_LABELS[s.status] || s.status) : s.status)}</span>
        ${s.page ? `<span class="find-response-muted">from</span> ${exhibitTagHtml(s.page)}` : ""}
      </div>
      <div class="find-response-text">${esc(s.response)}</div>
      ${s.reason ? `<div class="find-response-muted">${esc(s.reason)}</div>` : ""}
      ${rfCheckHtml(category, idx, s)}
      ${current && current !== s.response ? `<div class="find-response-muted">Replaces: ${esc(current.length > 200 ? current.slice(0, 200) + "…" : current)}</div>` : ""}
      <div class="find-response-actions">
        <button type="button" class="btn btn-primary" onclick="acceptFoundResponse('${category}', ${idx})">${icon("check")} Accept</button>
        <button type="button" class="btn" onclick="dismissFoundResponse('${category}', ${idx})">Dismiss</button>
      </div>
    </div>`;
};

/** Picks a Find response cut off by a reload back up (run-journal-ui.js): finds the item again by its wording */
window.resumeFindResponse = function resumeFindResponse({ category, idx, text = "" } = {}) {
  const kind = rfKind(category);
  const list = rfList(kind);
  const textOf = x => { try { return String(ResponseFinder.kindInfo(kind).textOf(x) || "").slice(0, 160); } catch { return ""; } };
  let i = list[idx] && (!text || textOf(list[idx]) === text) ? idx : list.findIndex(x => text && textOf(x) === text);
  if (i < 0 || !list[i] || list[i].foundResponse) return Promise.resolve(null);
  return findItemResponse(category, i);
};
