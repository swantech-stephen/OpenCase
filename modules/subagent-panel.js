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
var subagentPanelTimer = null;

function subagentElapsed(job) {
  if (!job.startedAt) return "waiting";
  const s = Math.max(0, Math.round((Date.now() - job.startedAt) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

window.renderSubagentPanel = function renderSubagentPanel() {
  let el = document.getElementById("subagentPanel");
  const jobs = agentPool.list();
  if (!jobs.length) {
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
      if (e.target.closest("[data-toggle]")) { subagentPanelOpen = !subagentPanelOpen; renderSubagentPanel(); }
    });
  }
  if (!subagentPanelTimer) subagentPanelTimer = setInterval(() => { if (subagentPanelOpen) renderSubagentPanel(); }, 1000);
  const { running, waiting } = agentPool.counts();
  const summary = `${running} running${waiting ? ` · ${waiting} waiting` : ""}`;
  el.className = subagentPanelOpen ? "is-open" : "";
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
    <div class="subagent-foot"><button type="button" class="btn" data-stop-all>Stop all</button></div>` : ""}`;
};

agentPool.subscribe(() => renderSubagentPanel());
