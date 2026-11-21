// Function Module: applyAiAvailability
window.applyAiAvailability = function applyAiAvailability() {
  document.querySelectorAll("[data-requires-ai]").forEach(el => {
    if (el.dataset.titleOriginal === undefined) el.dataset.titleOriginal = el.title || "";
    el.disabled = !aiAvailable;
    el.title = aiAvailable ? el.dataset.titleOriginal : "Needs a connected AI model";
  });
  if (window.updateChatWidgetVisibility) updateChatWidgetVisibility();
}
