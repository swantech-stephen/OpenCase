// Function Module: saveCaseState
window.saveCaseState = function saveCaseState() {
  if (!caseStateLoaded || !caseStorageKey || !window.idbKeyval) return;

  // Debounce: renderAll can fire several times for a single user action
  clearTimeout(saveCaseTimer);
  renderSaveStatus("saving");
  saveCaseTimer = setTimeout(() => {
    writeCaseToBrowser() // page images are stored apart from the case (case-browser-storage.js, issue #70)
      .then(() => { renderSaveStatus(); caseSaveWorked(); })
      .catch(err => {
        console.error("Failed to save case locally:", err);
        renderSaveStatus("error");
        logAI("Error", `Could not save case in this browser: ${err.message}`);
        caseSaveFailed(err);   // says why and what to do, once (storage-room.js)
      });
  }, 250);
}
