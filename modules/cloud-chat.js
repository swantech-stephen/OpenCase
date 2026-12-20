// Function Module: cloudChat
/** Sends a chat payload through the server, which adds the saved key. Resolves with the answer text. */
window.cloudChat = async function cloudChat(payload, { signal = null, title = "Chat" } = {}) {
  await aiUsageCheckCap();
  const started = Date.now();
  let res;
  try {
    res = await fetch("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ payload: { messages: payload.messages, temperature: payload.temperature, response_format: payload.response_format } }),
      ...(signal ? { signal } : {})
    });
  } catch (err) {
    if (signal && signal.aborted) throw AiRetry.stopped();
    const e = new Error("Couldn't reach the SuperSuit server. Check your connection and try again.");
    e.network = true;
    throw e;
  }
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (res.status === 401 || res.status === 403) throw new Error("Your session has expired. Reload the page and log in again.");
  if (res.status === 413) throw new Error("That request is too large to send. Try again with fewer pages.");
  if (!res.ok) {
    const e = new Error((data && data.error) || `AI request failed (HTTP ${res.status}).`);
    e.status = res.status;
    throw e;
  }
  recordAiUsage({ title, provider: data.provider, model: data.model, messages: payload.messages, reply: data.content, usage: data.usage, ms: Date.now() - started });
  return data.content;
}
