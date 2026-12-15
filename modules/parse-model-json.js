// Function Module: parseModelJSON
window.parseModelJSON = function parseModelJSON(fullContent) {
  // Reasoning models (Qwen, DeepSeek, gpt-oss) may think out loud first: drop <think>…</think> before the JSON
  const visible = String(fullContent || "").replace(/<(think|thinking|reasoning)>[\s\S]*?<\/\1>/gi, "").replace(/^[\s\S]*<\/(?:think|thinking|reasoning)>/i, "");
  let cleanContent = visible.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/, "").trim();
  cleanContent = extractFirstJSONObject(cleanContent);

  try {
    return JSON.parse(cleanContent);
  } catch (err) {
    const fallbackClean = cleanContent.replace(/[\r\n]+/g, " ");
    return JSON.parse(fallbackClean);
  }
}
