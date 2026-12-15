// Function Module: cloudFetchJSON
// A JSON answer from a cloud provider, through the server. Tried again like LM Studio's (AiRetry): a busy or
// unreachable server after a short wait, a reply that isn't valid JSON once with a note to the model.
window.cloudFetchJSON = async function cloudFetchJSON(payload, actionTitle, opts = {}) {
  const { signal = null } = opts;
  return AiRetry.withRetry(async (n, messages) => {
    const logDiv = document.getElementById("agentLog");
    let streamEntry = null;
    if (logDiv) {
      streamEntry = document.createElement("div");
      streamEntry.className = "log-entry active-stream";
      streamEntry.innerHTML = `
        <div class="log-title">${esc(actionTitle)}${n > 1 ? ` <span class="muted">(try ${n})</span>` : ""} <span class="pulse-dot muted">(waiting for ${esc(activeAiLabel())}…)</span></div>
        <div class="stream-text"></div>
        <div class="log-time">${new Date().toLocaleTimeString(uiLocale())}</div>
      `;
      logDiv.prepend(streamEntry);
    }
    try {
      const content = await cloudChat({ ...payload, messages }, { signal, title: actionTitle });
      if (streamEntry) streamEntry.querySelector(".stream-text").textContent = content;
      try {
        return parseModelJSON(String(content || ""));
      } catch (err) {
        const e = new Error(`The AI's reply wasn't valid JSON (${err.message}).`);
        e.badJson = true;
        e.reply = content;
        throw e;
      }
    } finally {
      streamEntry?.querySelector(".pulse-dot")?.remove();
    }
  }, { messages: payload.messages, signal, onRetry: text => aiRetryNote(actionTitle, text) });
};
