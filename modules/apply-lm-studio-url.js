// Function Module: applyLmStudioUrl
// LM Studio is called straight from this browser, at the address in AI settings (this computer by default, or
// another machine on the network). The address is also kept in this browser so the demo, which has no account, works.
window.applyLmStudioUrl = function applyLmStudioUrl() {
  const saved = aiSettings.config && aiSettings.config.lmstudio && aiSettings.config.lmstudio.baseUrl;
  let typed = saved;
  try {
    if (saved !== undefined) localStorage.setItem("opencase.lmStudioUrl", saved || "");
    else typed = localStorage.getItem("opencase.lmStudioUrl") || "";
  } catch { /* storage off: use what the settings say */ }
  window.LM_STUDIO_URL = AIProviders.lmStudioBase(typed) + "/chat/completions";
  return window.LM_STUDIO_URL;
};
