// Function Module: cloudFetchJSON
window.cloudFetchJSON = async function cloudFetchJSON(payload, actionTitle) {
  const logDiv = document.getElementById("agentLog");
  let streamEntry = null;
  if (logDiv) {
    streamEntry = document.createElement("div");
    streamEntry.className = "log-entry active-stream";
    streamEntry.innerHTML = `
      <div class="log-title">${esc(actionTitle)} <span class="pulse-dot muted">(waiting for ${esc(activeAiLabel())}…)</span></div>
      <div class="stream-text"></div>
      <div class="log-time">${new Date().toLocaleTimeString()}</div>
    `;
    logDiv.prepend(streamEntry);
  }

  try {
    const content = await cloudChat(payload);
    if (streamEntry) streamEntry.querySelector(".stream-text").textContent = content;
    return parseModelJSON(content);
  } finally {
    streamEntry?.querySelector(".pulse-dot")?.remove();
  }
}
