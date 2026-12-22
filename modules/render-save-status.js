// Function Module: renderSaveStatus
window.renderSaveStatus = function renderSaveStatus(state) {
  const el = document.getElementById("saveStatus");
  if (!el) return;
  if (IS_DEMO) {
    el.textContent = "Demo · not saved";
    el.className = "status-chip is-off";
    el.title = "This is a demo. Changes last until you close or reload the page.";
    return;
  }

  if (state === "saving") {
    el.textContent = "Saving…";
    el.className = "status-chip";
    return;
  }
  if (state === "error") {
    clearTimeout(saveStatusTimer);   // an earlier save's "Saved" must not land on top of this
    el.textContent = "Not saved in this browser";
    el.className = "status-chip is-warn";
    return;
  }

  // Comparing with the cloud copy fingerprints the whole case, so don't do it on every keystroke
  clearTimeout(saveStatusTimer);
  saveStatusTimer = setTimeout(() => {
    if (!caseHasContent()) {
      el.textContent = "Nothing to save yet";
      el.className = "status-chip is-off";
      return;
    }
    const inSync = fingerprintCase(caseData) === cloudSyncHash;
    el.textContent = inSync
      ? `Saved to cloud${cloudSyncedAt ? ` · ${formatDateTime(cloudSyncedAt)}` : ""}`
      : "Saved in this browser · not in cloud yet";
    el.className = `status-chip ${inSync ? "is-ok" : "is-warn"}`;
  }, 400);
}
