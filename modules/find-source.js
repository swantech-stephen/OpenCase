// Function Module: find-source (issue #602)
// The Find source button on each chronology fact, and Find sources for every fact with none: a subagent in the
// shared pool lists the case's documents, reads the likely pages and suggests the page and words that back the
// fact. The person accepts (the citation is added to the fact) or dismisses it; nothing changes on its own. When
// nothing supports the fact it is marked "No source found", so the person knows it rests on testimony.
// The agent's find_sources tool (agent-tool-find-sources.js) starts the same searches.

Object.assign(window.ICON_PATHS, { source: '<path d="M6 3h12v18l-6-4-6 4z"/>' });

var sourceJobs = new WeakMap();   // fact -> { state: "queued" | "running", agent, activity, promise, stopped }
var sourceFilter = "all";          // "all" | "unsourced"

const fsItem = idx => (caseData.timeline || [])[idx];
const fsLabel = item => { const t = String((item && item.event) || "").replace(/#\[[^\]]*\]/g, "").trim(); return t.length > 40 ? `${t.slice(0, 39)}…` : t; };

/** Starts (or queues) the search for one fact's source. Resolves with the fact's sourceSearch when done. */
window.findSource = function findSource(idx, { outside = false } = {}) {
  const item = fsItem(idx);
  if (!item || typeof item !== "object") return Promise.resolve(null);
  const have = sourceJobs.get(item);
  if (have) return have.promise;
  const job = { state: "queued" };
  sourceJobs.set(item, job);
  renderTimeline();
  job.promise = agentPool.run(ctx => { job.signal = ctx.signal; return fsRun(item, job); }, {
    label: `Find source · "${fsLabel(item)}"`, group: "find-source", outside, onStop: () => { job.stopped = true; }
  }).catch(err => { item.sourceSearch = { state: "error", reason: err && err.message ? err.message : "AI error", at: new Date().toISOString() }; })
    .finally(() => { if (sourceJobs.get(item) === job) sourceJobs.delete(item); renderTimeline(); })
    .then(() => item.sourceSearch || null);
  return job.promise;
};

async function fsRun(item, job) {
  if (sourceJobs.get(item) !== job || job.stopped) return;
  job.state = "running";
  job.agent = (window.sourceFinderCount = (window.sourceFinderCount || 0) + 1);
  renderTimeline();
  const done = (search) => {
    if (job.stopped) return;
    item.sourceSearch = { ...search, at: new Date().toISOString() };
    saveCaseState();
  };
  if (!DocBrowser.documents(caseData).length) return done({ state: "none", reason: "The case has no documents to search yet." });
  await checkAiAvailability();
  if (!aiAvailable) return done({ state: "error", reason: "No AI model is connected (AI settings)." });
  const idx = (caseData.timeline || []).indexOf(item);
  if (idx < 0) return;
  const [system, user] = SourceCheck.messages(caseData, idx);
  let seed = [];
  if (typeof meaningAvailable === "function" && meaningAvailable()) {
    seed = await meaningSearch(String(item.event || ""), { max: 3, signal: job.signal }).then(r => r.hits.map(h => h.page)).catch(() => []);
  }
  const out = await browseDocuments({
    signal: job.signal,
    job: "find",
    system: system.content,
    user: user.content,
    seed,
    answer: { name: "give_source", description: "Gives the page and the exact words on it that support the fact, or found: false when no page you read does.", schema: SourceCheck.SCHEMA },
    stopped: () => !!job.stopped,
    onStep: text => { job.activity = text; renderTimeline(); }
  });
  if (job.stopped) return;
  if (!out || !out.answer) return done({ state: "error", reason: "The model didn't answer. Try again, or pick a model that can use tools (AI settings)." });
  const read = out.read || [];
  const v = SourceCheck.verify(out.answer, read);
  if (!v.found) return done({ state: "none", reason: v.reason, searched: read.map(p => p.label).slice(0, 12) });
  done({ state: "found", suggestion: { page: v.page, quote: v.quote, reason: v.reason, model: typeof activeAiModel === "function" ? activeAiModel() : "" } });
}

/** Find sources for every fact with none (or only a pleading). `retry` includes the ones marked not found. */
window.findAllSources = async function findAllSources({ retry = false, outside = false } = {}) {
  const list = SourceCheck.needing(caseData, { retry });
  if (!list.length) { notify("Every fact already has a source, or is your testimony.", "info"); return []; }
  notify(`Looking for sources for ${list.length} fact${list.length === 1 ? "" : "s"}…`, "info");
  return Promise.all(list.map(i => findSource(i, { outside })));
};

window.acceptFoundSource = function acceptFoundSource(idx) {
  const item = fsItem(idx);
  const s = item && item.sourceSearch;
  if (!s || s.state !== "found") return;
  if (item.filed) { notify("This fact is marked as filed. Unlock it first.", "error"); return; }
  SourceCheck.apply(caseData, idx, s.suggestion);
  saveCaseState();
  renderAll();
  notify("Source added.");
};

window.dismissFoundSource = function dismissFoundSource(idx) {
  const item = fsItem(idx);
  if (!item) return;
  const job = sourceJobs.get(item);
  if (job) { job.stopped = true; sourceJobs.delete(item); }
  delete item.sourceSearch;
  saveCaseState();
  renderTimeline();
};

window.setSourceFilter = function setSourceFilter(value) {
  sourceFilter = value === "unsourced" ? "unsourced" : "all";
  renderTimeline();
};

/** The chronology filter: the facts with no source shown alone */
window.sourceFilterMatches = function sourceFilterMatches(item) {
  if (sourceFilter !== "unsourced") return true;
  return !SourceCheck.SOURCED.has(SourceCheck.statusOf(item)) && SourceCheck.statusOf(item) !== "testimony";
};

/** The Sources line above the chronology: how many facts trace to a document, a filter and Find sources */
window.sourceSummaryHtml = function sourceSummaryHtml() {
  const s = SourceCheck.summary(caseData);
  if (!s.total) return "";
  const open = s.missing + s.pleaded;
  const busy = (caseData.timeline || []).some(t => t && typeof t === "object" && sourceJobs.has(t));
  return `<div class="source-summary" role="status">
    ${icon("source")} <span><strong>Sources:</strong> ${[
      // Each part its own text, so the screen's language can translate it
      `${s.sourced} of ${s.total} ${s.total === 1 ? "fact cites" : "facts cite"} a document or an admission`,
      s.testimony ? `${s.testimony} your testimony` : "",
      s.pleaded ? `${s.pleaded} only in a pleading` : "",
      s.missing ? `${s.missing} with no source` : "",
      s.notFound ? `${s.notFound} no source found` : ""
    ].filter(Boolean).map(t => `<span>${t}</span>`).join(" · ")}</span>
    <span class="row-actions">
      <button type="button" class="btn-action side-filter-btn" aria-pressed="${sourceFilter === "unsourced"}" onclick="setSourceFilter('${sourceFilter === "unsourced" ? "all" : "unsourced"}')">${sourceFilter === "unsourced" ? "Show all" : "Show unsourced"}</button>
      ${open ? `<button type="button" class="btn btn-sm" ${busy ? "disabled" : ""} onclick="findAllSources()" title="Subagents look through the case's documents for each fact's source, for you to accept">${icon("search")} Find sources (${open})</button>` : ""}
    </span>
  </div>`;
};

/** The source button in a fact's row actions (not on testimony, or a fact that already cites something) */
window.findSourceButtonHtml = function findSourceButtonHtml(idx, item) {
  if (!item || typeof item !== "object" || FactKind.isTestimony(item) || SourceCheck.citesOf(item).length) return "";
  const busy = sourceJobs.has(item);
  return `<button type="button" class="btn-action btn-icon find-source-btn ${busy ? "is-busy" : ""}" onclick="findSource(${idx})" ${busy ? "disabled" : ""} title="Find the document that backs this fact">${icon("source", "Find source")}</button>`;
};

/** The search's progress, its suggestion, or "no source found", under the fact */
window.findSourceHtml = function findSourceHtml(idx, item) {
  if (!item || typeof item !== "object") return "";
  const job = sourceJobs.get(item);
  if (job) {
    return job.state === "queued"
      ? `<div class="find-response is-waiting" role="status"><span class="find-response-dot"></span> <span>Source: waiting for a free subagent…</span></div>`
      : `<div class="find-response is-running" role="status"><span class="find-response-dot"></span> Source · subagent ${job.agent} · ${job.activity ? esc(job.activity) : "looking through the case's documents"}…</div>`;
  }
  const s = item.sourceSearch;
  if (!s) return "";
  const close = `<button type="button" class="btn-action btn-icon" onclick="dismissFoundSource(${idx})" title="Dismiss">✕</button>`;
  if (s.state !== "found") {
    return `<div class="find-response ${s.state === "error" ? "is-error" : "is-none"} source-none" role="status">
      <span><span>${s.state === "error" ? "Couldn't look for a source" : "No source found"}:</span> ${esc(s.reason || "")}${s.searched && s.searched.length ? ` <span class="find-response-muted">(read ${s.searched.map(esc).join(", ")})</span>` : ""}</span>${close}</div>`;
  }
  const g = s.suggestion || {};
  return `<div class="find-response is-found source-found" role="status">
      <div class="find-response-head"><strong>Suggested source</strong> ${exhibitTagHtml(g.page)}</div>
      <div class="find-response-text">“${esc(g.quote)}”</div>
      ${g.reason ? `<div class="find-response-muted">${esc(g.reason)}</div>` : ""}
      <div class="find-response-actions">
        <button type="button" class="btn btn-primary" onclick="acceptFoundSource(${idx})">${icon("check")} Add citation</button>
        <button type="button" class="btn" onclick="dismissFoundSource(${idx})">Dismiss</button>
      </div>
    </div>`;
};
