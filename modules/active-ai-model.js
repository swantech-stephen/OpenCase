// Function Module: activeAiModel
/** Model name to send for the active provider. */
window.activeAiModel = function activeAiModel() {
  return aiModelFor(aiSettings.provider);
}
