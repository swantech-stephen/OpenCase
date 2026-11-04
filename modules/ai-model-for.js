// Function Module: aiModelFor
window.aiModelFor = function aiModelFor(provider, config = aiSettings.config) {
  return (config[provider] && config[provider].model) || AIProviders.PROVIDERS[provider].defaultModel;
}
