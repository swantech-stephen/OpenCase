// Function Module: streamFetchJSON
// Every AI call that wants a JSON answer comes through here. Cloud providers go through the server (which holds
// the key); LM Studio is streamed into the AI log as it writes. A dropped connection, a busy server or a model
// that goes quiet is tried again, and a reply that isn't valid JSON is asked for once more (AiRetry,
// ai-retry.js). `opts.signal` (a subagent's, from the pool) cuts the request off when the user stops it.
// `opts.model` asks LM Studio for another loaded model (the second reading's checker, #453).
window.streamFetchJSON = async function streamFetchJSON(payload, actionTitle, opts = {}) {
  if (aiSettings.provider !== "lmstudio") return cloudFetchJSON(payload, actionTitle, opts);
  const { signal = null } = opts;
  // Every request is cut to fit the loaded model's context first, and sent shorter once if the model refuses it
  return sendFitted(payload.messages, fitted => AiRetry.withRetry((n, messages) => lmStudioJSONOnce({ ...payload, messages }, actionTitle, signal, n, opts.model),
    { messages: fitted, signal, onRetry: text => aiRetryNote(actionTitle, text) }),
    { extra: payload.response_format, note: text => aiRetryNote(actionTitle, text) });
};

/** One try: send, stream the reply into the AI log, and read its JSON. */
async function lmStudioJSONOnce(payload, actionTitle, signal, attempt, model = "") {
  payload.stream = true;
  payload.model = model || activeAiModel();
  const started = Date.now();

  let res;
  try {
    res = await lmStudioFetch("/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      ...(signal ? { signal } : {})
    });
  } catch (err) {
    if (AiRetry.isStop(err) || (signal && signal.aborted)) throw AiRetry.stopped();
    const e = new Error(`Couldn't reach LM Studio at ${LM_STUDIO_URL.replace(/\/chat\/completions$/, "")}. Start its server and load a model, or change the address or provider in AI settings.`);
    e.network = true;
    throw e;
  }

  if (!res.ok) {
    let errorText = "";
    try { errorText = await res.text(); } catch { /* none */ }
    const e = new Error(`LM Studio HTTP ${res.status}: ${errorText}`);
    e.status = res.status;
    throw e;
  }

  const logDiv = document.getElementById("agentLog");
  let streamEntry = null;
  let streamContentEl = null;
  if (logDiv) {
    streamEntry = document.createElement("div");
    streamEntry.className = "log-entry active-stream";
    streamEntry.innerHTML = `
      <div class="log-title">${esc(actionTitle)}${attempt > 1 ? ` <span class="muted">(try ${attempt})</span>` : ""} <span class="pulse-dot muted">(streaming…)</span></div>
      <div class="stream-text"></div>
      <div class="log-time">${new Date().toLocaleTimeString()}</div>
    `;
    logDiv.prepend(streamEntry);
    streamContentEl = streamEntry.querySelector(".stream-text");
  }

  const decoder = new TextDecoder("utf-8");
  const sse = AiRetry.sseText();
  let fullContent = "";
  try {
    if (res.body) {
      for await (const value of AiRetry.readWithStall(res.body.getReader(), { signal })) {
        const words = sse.push(decoder.decode(value, { stream: true }));
        if (words) {
          fullContent += words;
          if (streamContentEl) streamContentEl.textContent = fullContent;
        }
      }
      fullContent += sse.push(decoder.decode()) + sse.end();
    } else {
      const data = await res.json();
      fullContent = data?.choices?.[0]?.message?.content || "";
    }
  } finally {
    streamEntry?.querySelector(".pulse-dot")?.remove();
  }
  if (streamContentEl) streamContentEl.textContent = fullContent;
  recordAiUsage({ title: actionTitle, provider: "lmstudio", model: payload.model, messages: payload.messages, reply: fullContent, ms: Date.now() - started });

  try {
    return parseModelJSON(fullContent);
  } catch (err) {
    const e = new Error(`The AI's reply wasn't valid JSON (${err.message}).`);
    e.badJson = true;
    e.reply = fullContent;
    throw e;
  }
}

/** A line in the AI log saying a call is being tried again, and why. */
window.aiRetryNote = function aiRetryNote(title, text) {
  if (typeof logAI === "function") logAI(title || "AI", text);
};
