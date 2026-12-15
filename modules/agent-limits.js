// Function Module: agentLimits — the agent's per-message limits (steps, changes, re-analyses), set in AI settings
// and kept in this browser. 0 means unlimited. See ChatAgent.normalizeLimits.
window.AGENT_LIMITS_KEY = "opencase.agentLimits";

window.agentLimits = function agentLimits() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(AGENT_LIMITS_KEY) || "null"); } catch {}
  return ChatAgent.normalizeLimits(saved);
};

window.setAgentLimits = function setAgentLimits(limits) {
  const l = ChatAgent.normalizeLimits(limits);
  const stored = {};
  Object.keys(l).forEach(k => { stored[k] = l[k] === Infinity ? 0 : l[k]; });
  try { localStorage.setItem(AGENT_LIMITS_KEY, JSON.stringify(stored)); } catch {}
  // A raised "at the same time" starts waiting subagents now, not when a running one finishes
  if (window.agentPool && typeof agentPool.refresh === "function") agentPool.refresh();
};
