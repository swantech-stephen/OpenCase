// Function Module: Plan first in the chat (#575). With the switch on (or "For big jobs" and a big request), the
// agent answers with a numbered plan (AgentPlan, agent-plan.js) instead of starting. The person edits, removes or
// reorders the steps and presses Run plan; each step then runs as its own subagent with only the tools it names
// (runPlanStep in case-chat.js), its progress shows on the plan, and a failed step can be retried alone. A plan
// can be saved as a routine, listed under Case → Work the case.

const PLAN_FIRST_KEY = "opencase.planFirst";

window.planFirstSetting = function planFirstSetting() {
  let v = "";
  try { v = localStorage.getItem(PLAN_FIRST_KEY) || ""; } catch {}
  return ["big", "always", "never"].includes(v) ? v : "big";
};

window.setPlanFirst = function setPlanFirst(value) {
  try { localStorage.setItem(PLAN_FIRST_KEY, value); } catch {}
  const sel = document.getElementById("chatPlanFirst");
  if (sel && sel.value !== value) sel.value = value;
};

/** Whether this agent message gets a plan first */
// A feature's own button (Build with agent on the case board, a skill) sends a prompt written for it: "big" plans
// only what the person typed, "always" plans those too
window.planFirstFor = function planFirstFor(text, { quick = false } = {}) {
  const mode = planFirstSetting();
  return mode === "always" || (mode === "big" && !quick && AgentPlan.isLarge(text));
};

/** Asks the model for a plan; returns the chat message (kind "plan", or an error line) */
window.makeChatPlan = async function makeChatPlan(text, { caseContext = "", pool = null, signal = null } = {}) {
  const registered = AgentTools.schemas("agent");
  pool = pool || ChatAgent.toolsFor("agent", [...window.CHAT_TOOLS, ...registered.read], { extraActions: registered.actions });
  const actionNames = new Set([...ChatAgent.ACTION_TOOLS, ...registered.actions].map(t => t.function.name));
  const actions = pool.filter(t => actionNames.has(t.function.name) && ![ChatAgent.SUBAGENT_TOOL, AgentPlan.STEP_TOOL].includes(t.function.name));
  // A small model plans better from the tools that fit the request than from every tool there is
  const picked = ToolRouter.pick({ text, tools: actions, skills: AgentSkills.list(), max: 24, core: [] });
  const tools = picked.tools.map(t => ({ name: t.function.name, description: t.function.description }));
  const documents = DiscoveryAudit.listDocuments(caseData).map(d => ({ label: d.label, name: d.name, pageCount: d.pageCount }));
  const now = new Date().toISOString();
  try {
    const raw = await streamFetchJSON({ model: MODEL_NAME, temperature: 0.2, response_format: AgentPlan.SCHEMA,
      messages: AgentPlan.messages({ request: text, caseContext, tools, documents }) }, "Plan first", { signal });
    const plan = AgentPlan.clean(raw, { known: [...actionNames], documents });
    if (plan.error) return { role: "assistant", text: `⚠️ ${plan.error}`, timestamp: now };
    logAI("Agent", `Plan: ${plan.steps.length} steps`);
    return { role: "assistant", kind: "plan", id: `plan-${Date.now().toString(36)}`, request: text, steps: plan.steps, timestamp: now };
  } catch (err) {
    return { role: "assistant", text: `⚠️ Couldn't write a plan: ${err.message}. Try again, or set Plan first to Never for this request.`, timestamp: now };
  }
};

const planById = id => (caseData.chatMessages || []).find(m => m.kind === "plan" && m.id === id);
const PLAN_STATE = { waiting: "", running: "Running…", done: "Done", failed: "Failed", stopped: "Stopped" };

/** The plan's card in the chat */
window.renderChatPlan = function renderChatPlan(msg) {
  const busy = !!msg.running;
  const est = AgentPlan.estimate(msg.steps, { local: aiSettings.provider === "lmstudio" });
  const pid = esc(msg.id);
  const steps = (msg.steps || []).map((s, i) => {
    const sid = esc(s.id);
    const locked = busy || s.state === "done" || s.state === "running";
    const field = (name, value, label, multi) => multi
      ? `<label class="plan-field"><span>${label}</span><textarea rows="3" ${locked ? "disabled" : ""} onchange="editPlanStep('${pid}','${sid}','${name}',this.value)">${esc(value)}</textarea></label>`
      : `<label class="plan-field"><span>${label}</span><input type="text" ${locked ? "disabled" : ""} value="${esc(value)}" onchange="editPlanStep('${pid}','${sid}','${name}',this.value)"></label>`;
    const result = s.state === "done" || s.state === "failed" || s.state === "stopped"
      ? `<p class="plan-result">${esc(s.error && s.state !== "done" ? s.error : s.summary || "")}${s.changes ? ` <span class="muted">(${s.changes} change${s.changes === 1 ? "" : "s"})</span>` : ""}</p>` : "";
    return `<li class="plan-step is-${esc(s.state || "waiting")}" data-step="${sid}">
      <div class="plan-step-head">
        <span class="plan-num">${i + 1}</span>
        ${field("title", s.title, "Step", false)}
        <span class="plan-state">${PLAN_STATE[s.state] || ""}</span>
        <span class="plan-step-actions">
          <button type="button" class="btn-link" ${locked || i === 0 ? "disabled" : ""} onclick="movePlanStep('${pid}','${sid}',-1)" aria-label="Move step ${i + 1} up" title="Move up">↑</button>
          <button type="button" class="btn-link" ${locked || i === msg.steps.length - 1 ? "disabled" : ""} onclick="movePlanStep('${pid}','${sid}',1)" aria-label="Move step ${i + 1} down" title="Move down">↓</button>
          <button type="button" class="btn-link" ${locked ? "disabled" : ""} onclick="removePlanStep('${pid}','${sid}')" aria-label="Remove step ${i + 1}" title="Remove">✕</button>
        </span>
      </div>
      ${field("instructions", s.instructions, "What it does", true)}
      ${field("tools", (s.tools || []).join(", "), "Tools it may use", false)}
      ${field("documents", (s.documents || []).join(", "), "Documents it reads", false)}
      ${s.unknownTools && s.unknownTools.length ? `<p class="field-hint">Left out tools that don't exist: ${esc(s.unknownTools.join(", "))}</p>` : ""}
      ${result}
      ${(s.state === "failed" || s.state === "stopped") && !busy ? `<button type="button" class="btn btn-sm" onclick="runChatPlan('${pid}', { only: '${sid}' })">Retry this step</button>` : ""}
    </li>`;
  }).join("");
  const left = (msg.steps || []).some(s => s.state !== "done");
  return `<div class="chat-plan" data-plan="${pid}">
    <div class="chat-plan-head"><strong>Plan</strong> <span class="muted">${esc(est.text)}</span></div>
    <p class="chat-plan-request">${esc(msg.request || "")}</p>
    <ol class="plan-steps">${steps}</ol>
    <div class="chat-plan-actions">
      ${busy ? `<button type="button" class="btn btn-sm" onclick="stopCaseChat()">Stop</button>`
        : left ? `<button type="button" class="btn btn-sm btn-primary" onclick="runChatPlan('${pid}')">${(msg.steps || []).some(s => s.state === "done") ? "Run the rest" : "Run plan"}</button>` : ""}
      <button type="button" class="btn btn-sm" ${busy ? "disabled" : ""} onclick="addPlanStep('${pid}')">Add a step</button>
      <button type="button" class="btn btn-sm" ${busy ? "disabled" : ""} onclick="savePlanAsRoutine('${pid}')">Save as a routine</button>
    </div>
  </div>`;
};

function planChanged() {
  saveCaseState();
  renderCaseChat();
}

window.editPlanStep = function editPlanStep(planId, stepId, field, value) {
  const step = (planById(planId)?.steps || []).find(s => s.id === stepId);
  if (!step) return;
  if (field === "tools" || field === "documents") step[field] = String(value || "").split(",").map(x => x.trim()).filter(Boolean);
  else step[field] = String(value || "");
  if (field === "tools") delete step.unknownTools;
  planChanged();
};

window.movePlanStep = function movePlanStep(planId, stepId, by) {
  const msg = planById(planId);
  if (!msg || msg.running) return;
  msg.steps = AgentPlan.move(msg.steps, msg.steps.findIndex(s => s.id === stepId), by);
  planChanged();
};

window.removePlanStep = function removePlanStep(planId, stepId) {
  const msg = planById(planId);
  if (!msg || msg.running) return;
  msg.steps = AgentPlan.remove(msg.steps, msg.steps.findIndex(s => s.id === stepId));
  planChanged();
};

window.addPlanStep = function addPlanStep(planId) {
  const msg = planById(planId);
  if (!msg || msg.running) return;
  msg.steps.push({ id: `p${Date.now().toString(36)}`, title: `Step ${msg.steps.length + 1}`, instructions: "", tools: [], documents: [], state: "waiting" });
  planChanged();
};

/**
 * Runs the plan's steps in order, each as its own subagent (or only the step named). Stops at a step that fails,
 * so it can be fixed and retried. Everything the plan changes is one History entry.
 */
window.runChatPlan = async function runChatPlan(planId, { only = null } = {}) {
  const msg = planById(planId);
  if (!msg) return { error: "That plan is gone." };
  if (window.caseChatRun || (typeof playbookRunning === "function" && playbookRunning())) {
    notify("The agent is busy. Wait for it to finish, or stop it.", "error");
    return { error: "busy" };
  }
  if (!msg.steps.some(s => s.instructions.trim() && (only ? s.id === only : s.state !== "done"))) return { error: "No steps to run." };
  const statusText = document.getElementById("chatStatusText");
  const run = ChatAgent.createRun("agent", agentLimits());
  run.abort = typeof AbortController === "function" ? new AbortController() : null;
  window.caseChatRun = run;
  holdCaseHistory("the agent's plan");
  msg.running = true;
  setChatRunning(true);
  planChanged();
  logAI("Agent", `Running the plan: ${msg.request}`);
  try {
    for (let i = 0; i < msg.steps.length; i++) {
      const s = msg.steps[i];
      if (only ? s.id !== only : s.state === "done") continue;
      if (!s.instructions.trim()) continue;
      if (run.stopped) { s.state = "stopped"; s.error = "Stopped before this step."; continue; }
      Object.assign(s, { state: "running", error: "", summary: "" });
      if (statusText) statusText.textContent = `Step ${i + 1} of ${msg.steps.length}: ${s.title}`;
      planChanged();
      let r;
      try { r = await runPlanStep(AgentPlan.task(s, AgentPlan.priorNotes(msg.steps, i)), { run, statusText }); }
      catch (err) { r = { status: "failed", error: err.message }; }
      const ok = r.status === "done";
      Object.assign(s, { state: ok ? "done" : run.stopped ? "stopped" : "failed", summary: r.summary || "", error: ok ? "" : r.error || r.status || "Failed", changes: (r.changes || []).length });
      planChanged();
      if (!ok && !only) {
        msg.steps.slice(i + 1).forEach(x => { if (x.state !== "done") x.state = "waiting"; });
        break;
      }
    }
  } finally {
    msg.running = false;
    if (window.caseChatRun === run) window.caseChatRun = null;
    setChatRunning(false);
    if (statusText) statusText.textContent = "";
    if (await releaseCaseHistory()) {
      const entry = caseHistory.entries[caseHistory.entries.length - 1];
      caseData.chatMessages.push({ role: "assistant", kind: "undo-offer", text: "The plan changed the case.", historyAt: entry.at, timestamp: new Date().toISOString() });
    }
    planChanged();
    renderAll();
  }
  return { steps: msg.steps.map(s => ({ title: s.title, state: s.state, summary: s.summary || "", error: s.error || "" })) };
};

/** Saves the plan as a routine: Case → Work the case lists it, and the agent can run it with run_playbook */
window.savePlanAsRoutine = function savePlanAsRoutine(planId, name = null) {
  const msg = planById(planId);
  if (!msg) return null;
  const label = name || window.prompt("Name for this routine", String(msg.request || "My plan").slice(0, 60));
  if (!label) return null;
  const pb = saveRoutine(label, AgentPlan.toRoutineSteps(msg.steps), { general: false });
  if (pb) notify(`Saved "${pb.label}". Run it from Case → Work the case.`, "success");
  return pb;
};
