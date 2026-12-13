// Function Module: checkAiAvailability
window.checkAiAvailability = async function checkAiAvailability() {
  await fetchAiSettings();
  const usingLocal = aiSettings.provider === "lmstudio";
  if (usingLocal) {
    aiAvailable = await lmStudioReachable();
  } else {
    // Cloud providers are not pinged on every load; "Test connection" in AI settings checks the key
    aiAvailable = cloudProviderConfigured();
  }

  const statusEl = document.getElementById("aiStatus");
  if (statusEl) {
    statusEl.textContent = aiAvailable ? "AI: connected" : "AI: not connected";
    statusEl.className = `status-chip ${aiAvailable ? "is-ok" : "is-off"}`;
    statusEl.title = aiAvailable
      ? `Using ${activeAiModel()}${usingLocal ? "" : ` (${activeAiLabel()})`}`
      : usingLocal
        ? "AI features are off. Start a local model in LM Studio, or choose another provider in AI settings."
        : `AI features are off. Add ${aiSettings.provider === "custom" ? "an endpoint address" : "an API key"} in AI settings.`;
  }
  applyAiAvailability();
}
