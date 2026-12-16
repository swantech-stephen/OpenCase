// AI settings → Tested models: the AI test bench's best model for each feature on this computer (issue #309).
// onUse({ provider, model }) fills the provider and model fields; nothing is saved until the user presses Save.
window.renderAiBenchSuggestions = async function renderAiBenchSuggestions(el, onUse, onUseForJob = null) {
  if (!el) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const none = `<p class="panel-hint">No test results on this computer yet. The test bench runs each AI feature on fictional cases with known right answers and scores each model you try: run <code>npm run eval -- --model &lt;id&gt;</code> once per model (see <code>dev tools/README.md</code>).</p>`;
  let data;
  try {
    const res = await fetch("/api/ai/bench", { credentials: "same-origin" });
    data = res.ok ? await res.json() : null;
  } catch { data = null; }
  if (!data || !Array.isArray(data.features) || !data.features.length) { el.innerHTML = none; return; }
  const providerName = (p) => (window.AIProviders && AIProviders.PROVIDERS && AIProviders.PROVIDERS[p] && AIProviders.PROVIDERS[p].label) || p;
  const pct = (t) => `${t.pct}%${t.agreePct != null ? `, agrees ${t.agreePct}%` : ""}${t.finishedPct != null ? `, finished ${t.finishedPct}%` : ""}${t.perTask != null ? `, ${t.perTask} requests per task` : ""}${t.perCall != null ? `, ${t.perCall}s per call` : ""}${t.retryPct ? `, asked again ${t.retryPct}%` : ""}${t.fixedPct ? `, fixed ${t.fixedPct}%` : ""}`;
  el.innerHTML = `
    <p class="panel-hint">From ${data.runs} test bench run${data.runs === 1 ? "" : "s"} on this computer. Scores are on fictional test cases; they show how carefully a model follows instructions, not that its work on your case is right, so check what the AI suggests. "Agrees" is how often its reading matched the right one the way Second reading compares them; a model that agrees often makes a good checking model. "Agent tasks" are whole jobs (find, read, act and stop) run through the agent's own loop; a model that scores well there makes a good agent model.</p>
    <table class="ai-bench-table">
      <thead><tr><th scope="col">Feature</th><th scope="col">Best tested model</th><th scope="col">Others tried</th><th scope="col"><span class="visually-hidden">Use</span></th></tr></thead>
      <tbody>${data.features.map((f, i) => `
        <tr>
          <th scope="row">${esc(f.feature)}</th>
          <td><strong>${esc(f.best.model)}</strong> <span class="panel-hint">${esc(providerName(f.best.provider))} · ${esc(pct(f.best))}</span></td>
          <td class="panel-hint">${f.tried.slice(1, 4).map(t => `${esc(t.model)} (${esc(pct(t))})`).join("; ") || "none"}</td>
          <td><button type="button" class="btn btn-sm ai-bench-use" data-i="${i}" aria-label="Use ${esc(f.best.model)}">Use</button>${onUseForJob && f.best.provider === "lmstudio" && window.JobModels && JobModels.fromBench(f.feature) ? ` <button type="button" class="btn btn-sm ai-bench-job" data-i="${i}" aria-label="Pick ${esc(f.best.model)} for ${esc(f.feature)}">For this job</button>` : ""}</td>
        </tr>`).join("")}
      </tbody>
    </table>`;
  el.querySelectorAll(".ai-bench-job").forEach(btn => btn.addEventListener("click", () => {
    const f = data.features[Number(btn.dataset.i)];
    onUseForJob({ job: JobModels.fromBench(f.feature), model: f.best.model });
  }));
  el.querySelectorAll(".ai-bench-use").forEach(btn => btn.addEventListener("click", () => {
    const best = data.features[Number(btn.dataset.i)].best;
    if (typeof onUse === "function") onUse({ provider: best.provider, model: best.model });
  }));
};
