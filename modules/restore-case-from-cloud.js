// Function Module: restoreCaseFromCloud
window.restoreCaseFromCloud = async function restoreCaseFromCloud() {
  const payload = await fetchCloudCasePayload();
  if (!payload) return false;

  const restored = JSON.parse(payload);
  if (!Array.isArray(restored?.exhibits)) return false;

  caseData = restored;
  migrateExhibitsToGroupedFormat();
  return true;
}
