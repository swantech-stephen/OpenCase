// Function Module: browse-documents
// Runs DocBrowser.browse() (doc-browser.js) against the AI model in AI settings: the model lists the case's
// documents, skims and reads the ones it picks, and answers. LM Studio gets the browse tools as real tool calls;
// a cloud provider (whose requests the server relays without tools) gets them described in the prompt and replies
// with JSON. Used by Find response (find-item-response.js).

/** One chat request with tools, not streamed. Resolves with the assistant message ({ content, tool_calls }). */
window.aiToolCall = async function aiToolCall(messages, tools) {
  if (window.cloudProviderConfigured && window.cloudProviderConfigured()) {
    const content = await window.cloudChat({ messages, temperature: 0.1 });
    return { role: "assistant", content: typeof content === "string" ? content : JSON.stringify(content) };
  }
  const res = await fetch(window.LM_STUDIO_URL || "http://localhost:1234/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: activeAiModel(), messages, ...(tools ? { tools, tool_choice: "auto" } : {}), temperature: 0.1, stream: false })
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`AI model returned HTTP ${res.status}: ${text.slice(0, 200)}`);
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("The AI model's reply couldn't be read."); }
  return (data && data.choices && data.choices[0] && data.choices[0].message) || { role: "assistant", content: "" };
};

/** DocBrowser.browse() with the model in AI settings. Same options, minus `call` and `caseData`. */
window.browseDocuments = function browseDocuments(options) {
  const cloud = !!(window.cloudProviderConfigured && window.cloudProviderConfigured());
  return DocBrowser.browse({ caseData, call: aiToolCall, nativeTools: !cloud, ...options });
};
