// Function Module: fetchAiSettings
/** Loads the saved provider, model and which keys exist. Falls back to LM Studio if the server can't be reached. */
window.fetchAiSettings = async function fetchAiSettings() {
  if (IS_DEMO) { applyLmStudioUrl(); return aiSettings; } // no account in the demo, so only a local model can be used
  try {
    const res = await fetch("/api/ai/settings");
    if (res.ok) window.aiSettings = await res.json();
  } catch {
    /* keep the current settings */
  }
  applyLmStudioUrl();
  return aiSettings;
}
