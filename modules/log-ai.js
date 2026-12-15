// Function Module: logAI
window.logAI = function logAI(action, reasoning) {
  const logDiv = document.getElementById("agentLog");
  if (!logDiv) return;
  const entry = document.createElement("div");
  entry.className = action === "Error" ? "log-entry is-error" : "log-entry";
  // Reasoning can be model output or file names, so it is always escaped
  entry.innerHTML = `
    <div class="log-title">${esc(action)}</div>
    <div class="log-reasoning">${esc(reasoning)}</div>
    <div class="log-time">${new Date().toLocaleTimeString(uiLocale())}</div>
  `;
  logDiv.prepend(entry);
}
