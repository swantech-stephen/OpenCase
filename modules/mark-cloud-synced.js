// Function Module: markCloudSynced
window.markCloudSynced = function markCloudSynced() {
  cloudSyncHash = fingerprintCase(caseData);
  cloudSyncedAt = new Date().toISOString();
  saveCaseState();
}
