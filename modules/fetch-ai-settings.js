// Function Module: fetchAiSettings
/** Loads the saved provider, model and which keys exist. Falls back to LM Studio if the server can't be reached. */
window.fetchAiSettings = async function fetchAiSettings() {
  try {
    const res = await fetch("/api/ai/settings");
    if (res.ok) window.aiSettings = await res.json();
  } catch {
    /* keep the current settings */
  }
  return aiSettings;
}
