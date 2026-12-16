// Function Module: activeAiModel
/** Model name to send for the active provider. */
window.activeAiModel = function activeAiModel() {
  return aiModelFor(aiSettings.provider);
}

/**
 * The model AI settings → Model for each job picks for a request (job-models.js), or the main model. LM Studio
 * only: a cloud provider always uses the model chosen for it. title: the request's log title; job: its job id.
 */
window.jobModelFor = function jobModelFor(title, job = "") {
  if (aiSettings.provider !== "lmstudio") return activeAiModel();
  const map = (aiSettings.config && aiSettings.config.lmstudio && aiSettings.config.lmstudio.jobModels) || {};
  return JobModels.modelFor(map, title, job) || activeAiModel();
};
