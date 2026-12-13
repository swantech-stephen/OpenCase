// Function Module: streamFetchJSON
window.streamFetchJSON = async function streamFetchJSON(payload, actionTitle) {
  // Every AI call comes through here. Cloud providers go through the server (which holds the key).
  if (aiSettings.provider !== "lmstudio") return cloudFetchJSON(payload, actionTitle);

  payload.stream = true;
  payload.model = activeAiModel();

  let res;
  try {
    res = await lmStudioFetch("/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
  } catch (err) {
    throw new Error(`Couldn't reach LM Studio at ${LM_STUDIO_URL.replace(/\/chat\/completions$/, "")}. Start its server and load a model, or change the address or provider in AI settings.`);
  }

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`LM Studio HTTP ${res.status}: ${errorText}`);
  }

  const logDiv = document.getElementById("agentLog");
  let streamEntry = null;
  let streamContentEl = null;

  if (logDiv) {
    streamEntry = document.createElement("div");
    streamEntry.className = "log-entry active-stream";
    streamEntry.innerHTML = `
      <div class="log-title">${esc(actionTitle)} <span class="pulse-dot muted">(streaming…)</span></div>
      <div class="stream-text"></div>
      <div class="log-time">${new Date().toLocaleTimeString()}</div>
    `;
    logDiv.prepend(streamEntry);
    streamContentEl = streamEntry.querySelector(".stream-text");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let fullContent = "";
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data: ")) continue;

      const dataStr = trimmed.replace(/^data:\s*/, "");
      if (dataStr === "[DONE]") continue;

      try {
        const parsedChunk = JSON.parse(dataStr);
        const delta = parsedChunk.choices?.[0]?.delta?.content || "";
        if (delta) {
          fullContent += delta;
          if (streamContentEl) {
            streamContentEl.textContent = fullContent;
          }
        }
      } catch (e) {
        // Ignore incomplete SSE chunk parses
      }
    }
  }

  if (streamEntry) {
    const dot = streamEntry.querySelector(".pulse-dot");
    if (dot) dot.remove();
  }

  return parseModelJSON(fullContent);
}
