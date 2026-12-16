// Function Module: browse-documents
// Runs DocBrowser.browse() (doc-browser.js) against the AI model in AI settings: the model lists the case's
// documents, skims and reads the ones it picks, and answers. LM Studio gets the browse tools as real tool calls;
// a cloud provider (whose requests the server relays without tools) gets them described in the prompt and replies
// with JSON. Used by Find response (find-item-response.js).

/**
 * One chat request with tools, not streamed. Resolves with the assistant message ({ content, tool_calls }).
 * Tried again like every AI call (AiRetry); `signal` cuts it off, and a reply taking longer than AiRetry's
 * first-token wait counts as a stall.
 */
window.aiToolCall = async function aiToolCall(messages, tools, { signal = null, job = "browse" } = {}) {
  if (window.cloudProviderConfigured && window.cloudProviderConfigured()) return AiRetry.withRetry(() => aiToolCallOnce(messages, tools, signal, job), { messages, signal, onRetry: text => aiRetryNote("Looking through the documents", text) });
  // A document search grows with every page read: fit it to the model, and send it shorter if the model refuses it
  const note = text => aiRetryNote("Looking through the documents", text);
  return sendFitted(messages, fitted => AiRetry.withRetry(() => aiToolCallOnce(fitted, tools, signal, job), { messages: fitted, signal, onRetry: note }), { tools, note });
};

async function aiToolCallOnce(messages, tools, signal, job = "browse") {
  if (window.cloudProviderConfigured && window.cloudProviderConfigured()) {
    const content = await window.cloudChat({ messages, temperature: 0.1 }, { signal, title: "Browse the documents" });
    return { role: "assistant", content: typeof content === "string" ? content : JSON.stringify(content) };
  }
  const timeout = typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(AiRetry.FIRST_TOKEN_MS) : null;
  const both = [signal, timeout].filter(Boolean);
  const sig = both.length > 1 && typeof AbortSignal.any === "function" ? AbortSignal.any(both) : both[0];
  let res, text;
  const started = Date.now();
  try {
    res = await lmStudioFetch("/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: jobModelFor("Browse the documents", job), messages, ...(tools ? { tools, tool_choice: "auto" } : {}), temperature: 0.1, stream: false }),
      ...(sig ? { signal: sig } : {})
    });
    text = await res.text();
  } catch (err) {
    if (signal && signal.aborted) throw AiRetry.stopped();
    const e = timeout && timeout.aborted
      ? Object.assign(new Error(`The model stopped responding (nothing for ${Math.round(AiRetry.FIRST_TOKEN_MS / 1000)}s).`), { stalled: true })
      : Object.assign(new Error("Couldn't reach the AI model. Check AI settings, or that LM Studio's server is running."), { network: true });
    throw e;
  }
  if (!res.ok) throw Object.assign(new Error(`AI model returned HTTP ${res.status}: ${text.slice(0, 200)}`), { status: res.status });
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("The AI model's reply couldn't be read."); }
  { const msg = data && data.choices && data.choices[0] && data.choices[0].message;
    recordAiUsage({ title: "Browse the documents", provider: "lmstudio", messages, reply: (msg && (msg.content || JSON.stringify(msg.tool_calls || ""))) || "", usage: data && data.usage && { in: data.usage.prompt_tokens, out: data.usage.completion_tokens }, ms: Date.now() - started }); }
  return (data && data.choices && data.choices[0] && data.choices[0].message) || { role: "assistant", content: "" };
}

/** DocBrowser.browse() with the model in AI settings. Same options, minus `call` and `caseData`; `signal` stops it. */
window.browseDocuments = function browseDocuments({ signal = null, job = "browse", ...options } = {}) {
  const cloud = !!(window.cloudProviderConfigured && window.cloudProviderConfigured());
  // Search by meaning when an embedding model is set (meaning-search.js): a small model then starts from the
  // pages closest to what it's looking for instead of guessing titles
  const meaning = typeof meaningAvailable === "function" && meaningAvailable()
    ? (query, { ref } = {}) => meaningSearch(query, { ref, signal }).catch(err => ({ error: err.message || String(err) }))
    : null;
  return DocBrowser.browse({ caseData, call: (messages, tools) => aiToolCall(messages, tools, { signal, job }), nativeTools: !cloud, meaning, ...options });
};
