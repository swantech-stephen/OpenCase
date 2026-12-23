// Function Module: Night shift (issue #452). Case → Night shift queues long AI jobs and runs them one after
// another; each job presses the same button a person would (Find response, Check against filings, Find
// contradictions, Suggest connections, Index for search by meaning), and those run their AI requests through the
// shared subagent pool at the AI settings' at-once limit. Everything comes back as suggestions to accept or
// dismiss. The queue is on the case, so after a reload it carries on where it stopped. Logic is in night-shift.js.

const nsEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
var nightShiftUI = { box: null, running: null, stopping: false, timer: null };

const nsUsage = () => {
  try { const s = AiUsage.summary(aiUsageState(), aiUsagePrices(), { caseKey: typeof caseStorageKey === "string" ? caseStorageKey : null }); return { calls: s.calls, inTok: s.inTok, outTok: s.outTok }; } catch { return null; }
};

/** Find response on every item of one kind still waiting for a response (and with no suggestion waiting) */
async function nsFindResponses(kind) {
  const category = kind === "admissions" ? "timeline" : kind;
  const list = caseData[ResponseFinder.kindInfo(kind).listKey] || [];
  const rows = list.map((item, idx) => ({ item, idx })).filter(({ item }) => item && typeof item === "object" && !item.filed && !item.foundResponse
    && (kind !== "admissions" || PartySide.isOurs(item, caseData.partyRole))
    && DiscoveryResponse.needsResponse(kind, DiscoveryResponse.statusOf(kind, item), item.response));
  if (!rows.length) return { status: "skipped", summary: "Nothing is waiting for a response." };
  const jobs = await Promise.all(rows.map(r => findItemResponse(category, r.idx)));
  const found = jobs.filter(j => j && j.state === "found").length;
  const failed = jobs.filter(j => j && j.state === "error");
  return { found, summary: `Searched ${rows.length}: ${found} response${found === 1 ? "" : "s"} found to review under each request${failed.length ? `; ${failed.length} couldn't be searched (${failed[0].reason})` : ""}.` };
}

window.NIGHT_SHIFT_RUNNERS = {
  "responses-admissions": () => nsFindResponses("admissions"),
  "responses-interrogatories": () => nsFindResponses("interrogatories"),
  "responses-documentRequests": () => nsFindResponses("documentRequests"),
  "check-filings": async () => {
    const out = await runFilingCheck({});
    const fixes = out.findings.filter(f => !f.question).length;
    const questions = out.findings.length - fixes;
    return { found: out.findings.length, summary: `Checked ${out.checked} item${out.checked === 1 ? "" : "s"}: ${fixes} fix${fixes === 1 ? "" : "es"} and ${questions} question${questions === 1 ? "" : "s"} to review in Check against filings.${out.note ? ` ${out.note}` : ""}` };
  },
  "contradictions": async () => {
    const theirs = Contradictions.statements(caseData).filter(s => s.side === "theirs").length;
    if (!theirs) return { status: "skipped", summary: "No statements from the other side yet." };
    const out = await findContradictions(null);
    return { found: out.added.length, summary: `Compared ${theirs} of their statements: ${out.added.length} new contradiction${out.added.length === 1 ? "" : "s"} in Find contradictions${out.failed ? `; ${out.failed} part${out.failed === 1 ? "" : "s"} failed` : ""}.` };
  },
  "board-connections": async () => {
    const cards = CaseBoard.boardOf(caseData).cards.slice();
    if (cards.length < 2) return { status: "skipped", summary: "The case board needs at least two cards." };
    let suggested = 0, tags = 0, done = 0;
    for (const card of cards) {
      if (nightShiftUI.stopping) break;
      if (!CaseBoard.boardOf(caseData).cards.some(c => c.id === card.id)) continue;
      const out = await caseBoardSuggestConnections(card.id);
      if (!out) continue;
      suggested += out.suggested || 0;
      tags += out.tagLinks || 0;
      done++;
    }
    return { found: suggested, summary: `${done} of ${cards.length} cards: ${suggested} suggested connection${suggested === 1 ? "" : "s"} (dashed on the board) and ${tags} from #tags.` };
  },
  "page-digests": async () => {
    const before = PageDigests.status(caseData);
    if (!before.total) return { status: "skipped", summary: "No pages with text yet." };
    if (!before.left) return { status: "skipped", summary: `All ${before.total} pages already have a digest.` };
    const out = await buildPageDigests();
    return { found: out.written, summary: `${out.done} of ${out.total} pages have a digest${out.failed ? `; ${out.failed} couldn't be done` : ""}.` };
  },
  "meaning-index": async () => {
    if (typeof meaningAvailable !== "function" || !meaningAvailable()) return { status: "skipped", summary: "No embedding model is set in AI settings → Search by meaning." };
    const st = await updateMeaningIndex();
    const err = window.meaningState && meaningState.progress && meaningState.progress.error;
    if (err) throw new Error(err);
    return { summary: `${st.indexed} of ${st.total} passages ready for search by meaning.` };
  }
};

/** Stops whatever the running job pressed */
function nsStopWork() {
  try { agentPool.stopGroup("find-response"); } catch {}
  try { if (window.filingCheckState && filingCheckState.running) stopFilingCheck(); } catch {}
  try { agentPool.stopGroup("contradictions"); } catch {}
  try { CaseBoard.boardOf(caseData).cards.forEach(c => { if (caseBoardSuggestRuns[c.id]) caseBoardStopSuggesting(c.id); }); } catch {}
  try { if (typeof stopMeaningIndex === "function") stopMeaningIndex(); } catch {}
  try { if (typeof stopPageDigests === "function" && pageDigestState.running) stopPageDigests(); } catch {}
}

/** Runs the queued jobs one after another. One run at a time; a second call joins it. */
window.runNightShift = function runNightShift() {
  if (nightShiftUI.running) return nightShiftUI.running;
  nightShiftUI.stopping = false;
  const run = (async () => {
    clearInterval(nightShiftUI.timer);
    // The stop time is checked every half minute while it runs
    nightShiftUI.timer = setInterval(() => {
      const s = NightShift.state(caseData);
      if (s.active && s.stopAtMs && Date.now() >= s.stopAtMs) stopNightShift(`Stopped at ${s.stopAt}, as set.`);
    }, 30000);
    logAI("Night shift", "Started.");
    try {
      let job;
      while (!nightShiftUI.stopping && (job = NightShift.next(caseData))) {
        const label = (NightShift.JOBS[job.kind] || {}).label || job.kind;
        // Left running twice by a page that closed: don't keep retrying a job that may be what stops the page
        if (job.status === "running" && (job.tries || 0) >= 2) {
          NightShift.finish(caseData, job.id, { status: "failed", error: "The page closed while this ran, twice; it wasn't tried again." });
          saveCaseState();
          continue;
        }
        NightShift.begin(caseData, job.id, { usage: nsUsage() });
        saveCaseState();
        renderNightShift();
        logAI("Night shift", `${label}…`);
        let out;
        try {
          const runner = NIGHT_SHIFT_RUNNERS[job.kind];
          if (!runner) throw new Error("This job can't run here.");
          out = await runner();
        } catch (err) {
          out = { status: "failed", error: err && err.message ? err.message : String(err) };
        }
        if (nightShiftUI.stopping) out = { ...out, status: "stopped", summary: `${out.summary ? `${out.summary} ` : ""}Stopped part way.` };
        // Stopped by stopNightShift, which already marked it
        if (NightShift.state(caseData).jobs.find(j => j.id === job.id)?.status === "running") {
          NightShift.finish(caseData, job.id, { status: out.status || "done", summary: out.summary, found: out.found, error: out.error, usage: nsUsage() });
        }
        logAI("Night shift", `${label}: ${out.error ? `failed (${out.error})` : out.summary || "done"}`);
        saveCaseState();
        renderNightShift();
      }
      const s = NightShift.state(caseData);
      if (s.active && s.stopAtMs && Date.now() >= s.stopAtMs) NightShift.stop(caseData, { reason: `Not started: the stop time (${s.stopAt}) came first.` });
    } finally {
      clearInterval(nightShiftUI.timer);
      nightShiftUI.running = null;
      saveCaseState();
      renderNightShift();
      const r = NightShift.report(caseData);
      if (r.done) {
        logAI("Night shift", `Finished: ${r.totals.found} to review${r.totals.failed ? `, ${r.totals.failed} failed` : ""}.`);
        if (typeof showAppNotification === "function") showAppNotification("Night shift finished", `${r.totals.found} things to review.`, "night-shift");
      }
    }
  })();
  nightShiftUI.running = run;
  return run;
};

window.startNightShift = function startNightShift(ids, { stopAt = "" } = {}) {
  const out = NightShift.start(caseData, ids, { stopAt });
  if (out.error) return out;
  saveCaseState();
  runNightShift();
  return out;
};

window.stopNightShift = function stopNightShift(reason = "Stopped.") {
  nightShiftUI.stopping = true;
  NightShift.stop(caseData, { reason });
  nsStopWork();
  saveCaseState();
  renderNightShift();
};

/** After the page loads: a shift that was running carries on */
window.resumeNightShift = function resumeNightShift() {
  if (typeof IS_DEMO !== "undefined" && IS_DEMO) return;
  const s = caseData && caseData.nightShift;
  if (!s || !s.active || !NightShift.next(caseData)) return;
  notify("The night shift is picking up where it stopped.", "info");
  runNightShift();
};

/** Where each job's results are reviewed */
const NS_REVIEW = {
  "responses-admissions": () => { setWorkspaceTab("chronology"); },
  "responses-interrogatories": () => { setWorkspaceTab("discovery"); },
  "responses-documentRequests": () => { setWorkspaceTab("discovery"); },
  "check-filings": () => openFilingCheck({ rerun: false }),
  "contradictions": () => openContradictions(),
  "board-connections": () => openCaseBoard(),
  "meaning-index": null
};

window.renderNightShift = function renderNightShift({ first = false } = {}) {
  const wrap = nightShiftUI.box;
  if (!wrap || (!first && !wrap.isConnected)) return;
  const s = NightShift.state(caseData);
  const r = NightShift.report(caseData);
  const busy = r.active;
  const counts = {
    "responses-admissions": () => (caseData.timeline || []).filter(t => t && PartySide.isOurs(t, caseData.partyRole) && DiscoveryResponse.needsResponse("admissions", DiscoveryResponse.statusOf("admissions", t), t.response)).length,
    "responses-interrogatories": () => (caseData.interrogatories || []).filter(t => t && DiscoveryResponse.needsResponse("interrogatories", DiscoveryResponse.statusOf("interrogatories", t), t.response)).length,
    "responses-documentRequests": () => (caseData.documentRequests || []).filter(t => t && DiscoveryResponse.needsResponse("documentRequests", DiscoveryResponse.statusOf("documentRequests", t), t.response)).length,
    "board-connections": () => CaseBoard.boardOf(caseData).cards.length
  };
  const hint = id => { try { const n = counts[id] ? counts[id]() : null; return n == null ? "" : id === "board-connections" ? ` (${n} card${n === 1 ? "" : "s"})` : ` (${n} waiting)`; } catch { return ""; } };
  wrap.innerHTML = `
    <p class="field-hint">Queue long AI jobs and leave them running, overnight for example. They run one after another through the subagent pool, at the "at the same time" limit in AI settings. Everything comes back as suggestions for you to accept or dismiss: nothing in the case changes on its own. Keep this page open; if it reloads, the shift picks up where it stopped.</p>
    ${busy ? "" : `<fieldset class="ns-pick"><legend>Jobs</legend>
      ${NightShift.orderFor(window.screenDialect !== "records").map(id => `<label class="ns-job"><input type="checkbox" value="${id}" ${id === "meaning-index" && !(typeof meaningAvailable === "function" && meaningAvailable()) ? "disabled" : ""}>
        <span><strong>${nsEsc(NightShift.JOBS[id].label)}</strong>${nsEsc(hint(id))}<br><span class="ns-detail">${nsEsc(NightShift.JOBS[id].detail)}</span></span></label>`).join("")}
      </fieldset>
      <div class="ns-bar"><label>Stop at (optional) <input type="time" class="field-input ns-stop-at" value="${nsEsc(s.stopAt || "")}"></label>
        <button type="button" class="btn btn-primary ns-start">Start night shift</button></div>`}
    ${s.jobs.length ? `<h3 class="ns-heading">${busy ? "Running" : "Report"}${r.totals.time ? ` · ${nsEsc(r.totals.time)}` : ""}${s.stopAt && busy ? ` · stops at ${nsEsc(s.stopAt)}` : ""}</h3>
      <ol class="ns-list">${r.lines.map((l, i) => `<li class="ns-line is-${nsEsc(l.status)}">
        <div class="ns-line-head"><strong>${nsEsc(l.label)}</strong><span class="ns-status">${nsEsc(l.status === "running" ? "running…" : l.status)}</span>${l.time ? `<span class="ns-time">${nsEsc(l.time)}</span>` : ""}</div>
        ${l.text ? `<p class="ns-text">${nsEsc(l.text)}</p>` : ""}
        ${l.usage ? `<p class="ns-usage">${l.usage.calls} AI request${l.usage.calls === 1 ? "" : "s"} · ${(l.usage.inTok + l.usage.outTok).toLocaleString()} tokens</p>` : ""}
        ${l.status === "done" && l.found && NS_REVIEW[l.kind] ? `<button type="button" class="btn btn-sm ns-review" data-i="${i}">Review</button>` : ""}
      </li>`).join("")}</ol>
      <p class="ns-total">${r.totals.found} thing${r.totals.found === 1 ? "" : "s"} to review${r.totals.failed ? ` · ${r.totals.failed} failed` : ""}${r.totals.calls ? ` · ${r.totals.calls} AI requests, ${(r.totals.inTok + r.totals.outTok).toLocaleString()} tokens` : ""}</p>
      <div class="ns-bar">${busy ? `<button type="button" class="btn btn-danger ns-stop">Stop the night shift</button>` : `<button type="button" class="btn ns-copy">Copy the report</button>`}</div>` : ""}`;
};

window.openNightShift = async function openNightShift() {
  const wrap = document.createElement("div");
  wrap.className = "ns";
  nightShiftUI.box = wrap;
  wrap.addEventListener("click", async ev => {
    const btn = ev.target.closest("button");
    if (!btn) return;
    if (btn.classList.contains("ns-start")) {
      const ids = [...wrap.querySelectorAll(".ns-pick input:checked")].map(i => i.value);
      const out = startNightShift(ids, { stopAt: wrap.querySelector(".ns-stop-at").value });
      if (out.error) return notify(out.error, "error");
      return renderNightShift();
    }
    if (btn.classList.contains("ns-stop")) return stopNightShift();
    if (btn.classList.contains("ns-copy")) {
      try { await navigator.clipboard.writeText(NightShift.reportText(caseData)); notify("Copied the report.", "success"); } catch { notify("Couldn't copy.", "error"); }
      return;
    }
    if (btn.classList.contains("ns-review")) {
      const line = NightShift.report(caseData).lines[Number(btn.dataset.i)];
      const go = line && NS_REVIEW[line.kind];
      if (!go) return;
      wrap.closest("dialog")?.close();
      go();
    }
  });
  renderNightShift({ first: true });
  await openDialog({ title: "Night shift", content: wrap, actions: [{ label: "Close", value: "close" }] });
  nightShiftUI.box = null;
};
