// Function Module: runs a playbook (playbooks.js) and shows it. Case → Work the case opens the list; each
// playbook runs its steps in order through the same tools the chat agent and the buttons use, shows each step
// as it goes, and ends with a brief: one line per step and a button to where its results wait. Everything a
// playbook changes is one History entry, so one Undo takes it back. The agent tool run_playbook calls runPlaybook.

var playbookRun = null;   // { id, run, rows: [{ id, label, state, text, attention, review }], stopped }

/** One tool call, whichever kind of tool it is (the chat loop's own dispatch, without a model) */
async function playbookCall(name, args, run, outside) {
  if (AgentTools.has(name)) {
    const out = await AgentTools.call(name, args, { run, caseData, subagent: null, inPool: outside,
      claimEdit: () => ChatAgent.claimEdit(run), fail: error => ({ result: { error } }) });
    return { result: out.result, stepText: out.step && out.step.text };
  }
  if (ChatAgent.isActionTool(name)) {
    const out = await runAgentAction(name, JSON.stringify(args || {}), run);
    return { result: out.result, stepText: out.step && out.step.text };
  }
  return { result: await executeChatTool(name, args || {}) };
}

/** A step whose work comes in numbers (requests still without a response): a few per call, the lines added up */
async function playbookBatches(step, run, outside, onPart) {
  const numbers = typeof window[step.batch.from] === "function" ? window[step.batch.from](step.batch.arg) : [];
  if (!numbers.length) return { skipped: "Every one already has a response." };
  let found = 0, searched = 0, last = null;
  for (let i = 0; i < numbers.length; i += step.batch.size) {
    if (run.stopped) break;
    onPart(`${Math.min(i + step.batch.size, numbers.length)} of ${numbers.length}`);
    last = await playbookCall(step.tool, { ...step.args, numbers: numbers.slice(i, i + step.batch.size) }, run, outside);
    const r = last.result || {};
    if (r.error) return last;
    found += Number(r.found) || 0;
    searched += Number(r.searched) || 0;
  }
  return { result: { ok: true, searched, found }, stepText: `Searched ${searched}: ${found} found${found ? ", shown under each for review" : ""}` };
}

/**
 * Runs a playbook. Returns { id, rows, text, changed } or { error }. onUpdate() is called as steps move.
 */
window.runPlaybook = async function runPlaybook(id, { outside = false, onUpdate = () => {}, values = null } = {}) {
  const pb = Playbooks.find(id);
  if (!pb) return { error: `No playbook "${id}". Use one of: ${Playbooks.list().map(p => p.id).join(", ")}.` };
  id = pb.id;
  if (playbookRun) return { error: "A playbook is already running." };
  // A playbook suggests; it isn't held to the chat's per-message cap on changes
  const run = ChatAgent.createRun("agent", { ...agentLimits(), edits: 0 });
  const steps = Playbooks.plan(id, caseData, { ai: !!window.aiAvailable, today: DiscoveryResponse.todayIso(), values });
  if (pb.routine && steps.length && steps.every(s => s.skip)) return { error: steps[0].skip };
  const rows = steps.map(s => ({ id: s.id, label: s.label, state: s.skip ? "skipped" : "waiting", text: s.skip || "", attention: false, review: s.review || null }));
  playbookRun = { id, run, rows, stopped: false };
  holdCaseHistory(`the playbook "${pb.label}"`);
  logAI("Playbook", `${pb.label}: started`);
  onUpdate();
  try {
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i], row = rows[i];
      if (row.state === "skipped") continue;
      if (run.stopped) { row.state = "skipped"; row.text = "Stopped before this step."; continue; }
      row.state = "running";
      row.text = "";
      onUpdate();
      let outcome;
      try {
        outcome = step.batch
          ? await playbookBatches(step, run, outside, part => { row.text = part; onUpdate(); })
          : await playbookCall(step.tool, step.args, run, outside);
      } catch (err) { outcome = { error: err && err.message ? err.message : String(err) }; }
      const ln = Playbooks.line(step, outcome);
      Object.assign(row, { state: ln.failed ? "failed" : ln.skipped ? "skipped" : "done", text: ln.text, attention: ln.attention });
      logAI("Playbook", `${step.label}: ${ln.text}`);
      onUpdate();
    }
  } finally {
    playbookRun = null;
  }
  const changed = await releaseCaseHistory();
  const done = rows.filter(r => r.state !== "skipped" || r.text);
  const text = Playbooks.brief(id, done);
  if (!caseData.playbookBriefs || typeof caseData.playbookBriefs !== "object") caseData.playbookBriefs = {};
  caseData.playbookBriefs[id] = { at: Date.now(), rows: rows.map(r => ({ id: r.id, label: r.label, state: r.state, text: r.text, attention: r.attention })) };
  saveCaseState();
  renderAll();
  logAI("Playbook", `${pb.label}: finished`);
  return { id, rows, text, changed, stopped: run.stopped };
};

window.playbookRunning = () => !!playbookRun;

window.stopPlaybook = function stopPlaybook() {
  if (!playbookRun) return;
  playbookRun.run.stopped = true;
  ["find", "atomize", "filing", "chat"].forEach(g => { try { agentPool.stopGroup(g); } catch {} });
};

/** Goes to where a step's results wait */
window.playbookReview = function playbookReview(pbId, stepId) {
  const step = (Playbooks.byId(pbId) || { steps: [] }).steps.find(s => s.id === stepId);
  if (!step || !step.review) return;
  document.querySelectorAll("dialog.app-dialog[open]").forEach(d => { if (d.querySelector(".playbooks")) d.close(); });
  if (step.review.tab) setWorkspaceTab(step.review.tab, { focus: true });
  else if (typeof window[step.review.fn] === "function") window[step.review.fn]();
};

const pbIcon = { waiting: "○", running: "◐", done: "●", skipped: "–", failed: "✕" };
function playbookRowsHtml(pbId, rows, running) {
  return `<ol class="pb-steps">${rows.map(r => `
    <li class="pb-step is-${r.state}${r.attention ? " needs-look" : ""}">
      <span class="pb-icon" aria-hidden="true">${pbIcon[r.state] || ""}</span>
      <div class="pb-body"><strong>${esc(r.label)}</strong>${r.state === "running" ? ` <span class="muted">working${r.text ? ` (${esc(r.text)})` : ""}…</span>` : r.text ? `<div class="pb-text">${esc(r.text)}</div>` : ""}</div>
      ${!running && r.attention && (Playbooks.byId(pbId).steps.find(s => s.id === r.id) || {}).review ? `<button type="button" class="btn btn-sm" data-review="${esc(r.id)}">${esc(Playbooks.byId(pbId).steps.find(s => s.id === r.id).review.label)}</button>` : ""}
    </li>`).join("")}</ol>`;
}

window.openPlaybooks = async function openPlaybooks(startId = "") {
  const box = document.createElement("div");
  box.className = "playbooks";
  const state = { open: startId || "", last: null, values: {} };
  const docOptions = () => DiscoveryAudit.listDocuments(caseData).map(d => d.label);
  const render = () => {
    const running = playbookRun;
    box.innerHTML = `
      <p class="muted">A playbook works through the whole case in a set order and ends with a short brief. What it finds waits for you to accept; anything it changed is one step in History, so Undo takes it back.</p>
      <div class="pb-record"><button type="button" class="btn btn-sm" data-record>${window.routineRecording ? "Recording… stop it with the bar at the bottom" : "Record a routine"}</button>
        <span class="muted">Press the buttons you always press for a new document; save them as your own playbook to run on the next one.</span></div>
      ${Playbooks.listFor(MatterType.isCourt(caseData), { all: document.body.classList.contains("show-court-tools") }).map(pb => {
        const isRunning = running && running.id === pb.id;
        const saved = caseData.playbookBriefs && caseData.playbookBriefs[pb.id];
        const rows = isRunning ? running.rows : state.last && state.last.id === pb.id ? state.last.rows : saved ? saved.rows : null;
        const vals = state.values[pb.id] || {};
        const plan = Playbooks.plan(pb.id, caseData, { ai: !!window.aiAvailable, today: DiscoveryResponse.todayIso(), values: vals });
        const blocked = plan.every(s => s.skip) && !(pb.routine && (pb.slots || []).length);
        const docs = docOptions();
        const slotsHtml = pb.routine && (pb.slots || []).length ? `<div class="pb-slots">${pb.slots.map(sl => `<label>Run on the ${esc(sl.name)}
            <select class="field-input" data-slot="${esc(sl.name)}"><option value="">Choose…</option>${docs.map(d => `<option${vals[sl.name] === d ? " selected" : ""}>${esc(d)}</option>`).join("")}</select></label>`).join("")}</div>` : "";
        return `<section class="pb-card${isRunning ? " is-running" : ""}${state.open === pb.id ? " is-asked" : ""}" data-pb="${esc(pb.id)}">
          <div class="pb-head">
            <div><h3>${esc(pb.label)}${pb.ai ? ` <span class="badge">uses AI</span>` : ""}${pb.routine ? ` <span class="badge">yours</span>` : ""}</h3><p class="muted">${esc(pb.description)}</p>${slotsHtml}</div>
            ${isRunning ? `<button type="button" class="btn" data-stop>Stop</button>` : `<button type="button" class="btn btn-primary" data-run="${esc(pb.id)}" ${running || blocked ? "disabled" : ""} ${blocked ? `title="${esc(plan[0].skip)}"` : ""}>Run</button>`}
          </div>
          ${rows ? `${!isRunning && saved && !(state.last && state.last.id === pb.id) ? `<p class="muted pb-when">Last run ${esc(new Date(saved.at).toLocaleString())}</p>` : ""}${playbookRowsHtml(pb.id, rows, isRunning)}`
            : `<ul class="pb-plan">${plan.map(s => `<li class="${s.skip ? "is-skip" : ""}">${esc(s.label)}${s.skip ? ` <span class="muted">· ${esc(s.skip)}</span>` : ""}</li>`).join("")}</ul>`}
          ${(rows && !isRunning) || pb.routine ? `<div class="pb-foot">${rows && !isRunning ? `<button type="button" class="btn btn-sm" data-copy="${esc(pb.id)}">Copy the brief</button>` : ""}${pb.routine && !isRunning ? `<button type="button" class="btn btn-sm btn-danger" data-delete-routine="${esc(pb.id)}">Delete routine</button>` : ""}</div>` : ""}
        </section>`;
      }).join("")}`;
  };
  box.addEventListener("click", async ev => {
    const b = ev.target.closest("button");
    if (!b) return;
    if (b.dataset.run) {
      const id = b.dataset.run;
      const out = await runPlaybook(id, { onUpdate: render, values: state.values[id] || {} });
      if (out.error) notify(out.error, "error");
      else {
        state.last = out;
        const look = out.rows.filter(r => r.attention).length;
        notify(out.stopped ? "Playbook stopped." : look ? `Done: ${look} thing${look === 1 ? "" : "s"} to look at.` : "Done: nothing needs you right now.", out.stopped ? "info" : "success");
      }
      render();
    } else if (b.hasAttribute("data-record")) {
      if (!window.routineRecording) { startRoutineRecording(); b.closest("dialog").close(); }
    } else if (b.dataset.deleteRoutine) {
      if (deleteRoutine(b.dataset.deleteRoutine)) render();
    } else if (b.hasAttribute("data-stop")) { stopPlaybook(); b.disabled = true; b.textContent = "Stopping…"; }
    else if (b.dataset.review) playbookReview(b.closest("[data-pb]").dataset.pb, b.dataset.review);
    else if (b.dataset.copy) {
      const id = b.dataset.copy;
      const rows = state.last && state.last.id === id ? state.last.rows : (caseData.playbookBriefs[id] || {}).rows || [];
      try { await navigator.clipboard.writeText(exportDocText(Playbooks.brief(id, rows.filter(r => r.text)))); notify("Brief copied.", "success"); }
      catch { notify("Couldn't copy.", "error"); }
    }
  });
  box.addEventListener("change", ev => {
    const sel = ev.target.closest("select[data-slot]");
    if (!sel) return;
    const id = sel.closest("[data-pb]").dataset.pb;
    state.values[id] = { ...(state.values[id] || {}), [sel.dataset.slot]: sel.value };
    render();
  });
  render();
  // Opened for one playbook (a suggestion on the main screen): bring its card into view
  if (state.open) setTimeout(() => { const card = [...box.querySelectorAll("[data-pb]")].find(el => el.dataset.pb === state.open); if (card) { card.classList.add("is-asked"); card.scrollIntoView({ block: "start" }); } }, 0);
  await openDialog({ title: "Work the case", content: box, actions: [{ label: "Close", value: "close" }] });
};
