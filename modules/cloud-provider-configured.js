// Function Module: cloudProviderConfigured
/** True when the active cloud provider has what it needs (key, or endpoint address for a custom one). */
window.cloudProviderConfigured = function cloudProviderConfigured() {
  const p = aiSettings.provider;
  if (p === "custom") return !!(aiSettings.config.custom && aiSettings.config.custom.baseUrl);
  return !!aiSettings.hasKey[p];
}
