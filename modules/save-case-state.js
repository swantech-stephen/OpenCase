// Function Module: saveCaseState
window.saveCaseState = function saveCaseState() {
  if (!caseStateLoaded || !caseStorageKey || !window.idbKeyval) return;

  // Debounce: renderAll can fire several times for a single user action
  clearTimeout(saveCaseTimer);
  renderSaveStatus("saving");
  saveCaseTimer = setTimeout(() => {
    idbKeyval.set(caseStorageKey, { caseData, cloudSyncHash, cloudSyncedAt })
      .then(() => renderSaveStatus())
      .catch(err => {
        console.error("Failed to save case locally:", err);
        renderSaveStatus("error");
        logAI("Error", `Could not save case in this browser: ${err.message}`);
      });
  }, 250);
}
