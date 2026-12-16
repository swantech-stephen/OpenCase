// Function Module: the shared subagent pool and its panel.
// window.agentPool is the one queue every subagent runs in (the chat agent's tasks, Find response, the case board's
// Suggest connections), limited together by AI settings → "Subagents running at once". The panel at the bottom
// of the page shows what is running and waiting, from any feature, with a Stop button for each.

window.agentPool = AgentPool.create({
  limit: () => {
    const l = typeof agentLimits === "function" ? agentLimits() : { parallel: 3 };
    const own = l.parallel > 0 && l.parallel !== Infinity ? l.parallel : 0;
    // Several LM Studio servers: as many at once as they take together (those answering); each server's own
    // "at once" in AI settings sets its share
    if (typeof aiSettings !== "undefined" && aiSettings.provider === "lmstudio" && typeof lmStudioServers === "function") {
      const { list, state } = lmStudioServers();
      if (list.length > 1) return Math.max(1, LmStudioPool.capacity(list, { state }));
    }
    return own;
  }
});

var subagentPanelOpen = false;
var subagentDismissedId = 0;   // failures up to this job id have been seen and dismissed
var subagentPanelTimer = null;

function subagentElapsed(job) {
  if (!job.startedAt) return "waiting";
  const s = Math.max(0, Math.round((Date.now() - job.startedAt) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

window.renderSubagentPanel = function renderSubagentPanel() {
  let el = document.getElementById("subagentPanel");
  const jobs = agentPool.list();
  // Failures since the last dismiss stay listed after everything finishes, so they aren't missed
  const failed = agentPool.recent().filter(j => j.state === "failed" && j.id > subagentDismissedId);
  // Jobs a reload cut off (run-journal-ui.js), to resume or discard
  const cut = typeof interruptedRuns === "function" ? interruptedRuns() : [];
  if (!jobs.length && !failed.length && !cut.length) {
    if (el) el.remove();
    clearInterval(subagentPanelTimer);
    subagentPanelTimer = null;
    return;
  }
  if (!el) {
    el = document.createElement("section");
    el.id = "subagentPanel";
    el.setAttribute("aria-label", "Subagents");
    document.body.appendChild(el);
    el.addEventListener("click", e => {
      const stop = e.target.closest("[data-stop-job]");
      if (stop) { agentPool.stop(Number(stop.dataset.stopJob)); return; }
      if (e.target.closest("[data-stop-all]")) { agentPool.stopGroup(null); return; }
      const resume = e.target.closest("[data-resume-run]");
      if (resume) { resumeInterruptedRuns(resume.dataset.resumeRun || null); return; }
      const drop = e.target.closest("[data-discard-run]");
      if (drop) { discardInterruptedRuns(drop.dataset.discardRun || null); return; }
      if (e.target.closest("[data-dismiss-failed]")) { subagentDismissedId = Math.max(0, ...agentPool.recent().map(j => j.id)); subagentPanelOpen = false; renderSubagentPanel(); return; }
      if (e.target.closest("[data-toggle]")) { subagentPanelOpen = !subagentPanelOpen; renderSubagentPanel(); }
    });
  }
  if (!subagentPanelTimer) subagentPanelTimer = setInterval(() => { if (subagentPanelOpen) renderSubagentPanel(); }, 1000);
  const { running, waiting } = agentPool.counts();
  const summary = [jobs.length ? `${running} running` : cut.length ? "" : "done", waiting ? `${waiting} waiting` : "", failed.length ? `${failed.length} failed` : "", cut.length ? `${cut.length} cut off` : ""].filter(Boolean).join(" · ");
  el.className = [subagentPanelOpen ? "is-open" : "", failed.length ? "has-failed" : "", cut.length ? "has-cut" : ""].filter(Boolean).join(" ");
  el.innerHTML = `
    <button type="button" class="subagent-pill" data-toggle aria-expanded="${subagentPanelOpen}">
      <span class="subagent-dot" aria-hidden="true"></span> Subagents:<span class="subagent-summary" role="status" aria-live="polite">${summary}</span>
    </button>
    ${subagentPanelOpen ? `<ol class="subagent-list">
      ${jobs.map(j => `<li class="is-${j.state}">
        <span class="subagent-label">${esc(j.label)}${j.detail ? `<span class="muted"> · ${esc(j.detail)}</span>` : ""}</span>
        <span class="subagent-time muted">${subagentElapsed(j)}</span>
        <button type="button" class="btn-action subagent-stop" data-stop-job="${j.id}" aria-label="Stop ${esc(j.label)}" title="Stop">■</button>
      </li>`).join("")}
    </ol>
    ${failed.length ? `<h3 class="subagent-head">Failed</h3><ol class="subagent-list subagent-failed">
      ${failed.map(j => `<li class="is-failed"><span class="subagent-label">${esc(j.label)}<span class="subagent-error"> ${esc(j.error || "AI error")}</span></span></li>`).join("")}
    </ol>` : ""}
    ${cut.length ? `<h3 class="subagent-head">Cut off when the page closed</h3><ol class="subagent-list subagent-cut">
      ${cut.map(r => `<li class="is-cut"><span class="subagent-label">${esc(r.label)}${r.done && r.done.length ? `<span class="muted"> · ${r.done.length} done</span>` : ""}</span>
        <button type="button" class="btn btn-small" data-resume-run="${esc(r.uid)}">Resume</button>
        <button type="button" class="btn-action" data-discard-run="${esc(r.uid)}" aria-label="Discard ${esc(r.label)}" title="Discard">×</button></li>`).join("")}
    </ol>` : ""}
    <div class="subagent-foot">${cut.length > 1 ? `<button type="button" class="btn btn-primary" data-resume-run="">Resume all</button><button type="button" class="btn" data-discard-run="">Discard all</button>` : ""}${jobs.length ? `<button type="button" class="btn" data-stop-all>Stop all</button>` : ""}${failed.length ? `<button type="button" class="btn" data-dismiss-failed>Dismiss failures</button>` : ""}</div>` : ""}`;
};

agentPool.subscribe(() => renderSubagentPanel());
