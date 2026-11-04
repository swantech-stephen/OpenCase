// Function Module: hasUnsyncedChanges
window.hasUnsyncedChanges = function hasUnsyncedChanges() {
  flushActiveDraft();
  return caseHasContent() && fingerprintCase(caseData) !== cloudSyncHash;
}
