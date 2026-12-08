// Function Module: restoreCaseFromCloud
window.restoreCaseFromCloud = async function restoreCaseFromCloud() {
  const payload = await fetchCloudCasePayload();
  if (!payload) return false;

  const restored = JSON.parse(payload);
  if (!CaseDocs.looksLikeCase(restored)) return false;

  caseData = restored; // loadCaseState runs normalizeCaseData next, which brings an older case up to date
  return true;
}
